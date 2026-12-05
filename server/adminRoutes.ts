import crypto from 'crypto';
import type { NextFunction, Request, Response, Router } from 'express';
import fs from 'fs';
import { and, asc, desc, eq, gte, ilike, inArray, lt, lte, ne, or, sql } from 'drizzle-orm';
import {
  achievements,
  activityLogs,
  auditLogs,
  backups,
  clubMembers,
  clubMentors,
  clubs,
  collegeSettings,
  notifications,
  publicLeaderboardLinks,
  sessions,
  users,
} from '../src/db/schema.ts';
import {
  AuthedRequest,
  computeLeaderboard,
  createNotification,
  invalidateUserSessions,
  notifyAllAdmins,
  requireAuth,
  requireRole,
  writeActivityLog,
  writeAuditLog,
} from './auth.ts';
import {
  createJsonBackupSnapshot,
  db,
  hashPassword,
  normalizeDedupeKey,
  resolveSafeBackupPath,
  restoreFromBackupData,
  runDbQuery,
} from './db.ts';

type AsyncRoute = (req: AuthedRequest, res: Response, next: NextFunction) => Promise<any>;

function asyncHandler(fn: AsyncRoute) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as AuthedRequest, res, next)).catch((error: any) => {
      console.error('Admin route handler error:', error);
      if (!res.headersSent) {
        res.status(500).json({ error: error?.message || 'An unexpected server error occurred.' });
      }
    });
  };
}

function isValidEmail(val: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
}

function isValidDateStr(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

function safeStr(val: unknown, maxLen = 500): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function isValidSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/src/assets/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export type BulkMembershipFn = (params: {
  clubId: number;
  clubName: string;
  action: 'add' | 'remove';
  identifiers: string[];
  actor: { id: number; full_name: string; role: string };
}) => Promise<{
  succeeded: Array<{ identifier: string; studentName: string; pwId: string }>;
  failed: Array<{ identifier: string; reason: string }>;
}>;

export function registerAdminRoutes(router: Router, processBulkClubMembership: BulkMembershipFn) {
  // =========================================================================
  // 7.1 College Control Center
  // =========================================================================

  router.get(
    '/admin/dashboard',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (_req, res) => {
      const [
        allUsers,
        activeClubs,
        allAchievements,
        activeMentors,
        recentActivities,
      ] = await runDbQuery('admin.dashboard', () =>
        Promise.all([
          db
            .select({ role: users.role, is_active: users.is_active })
            .from(users)
            .where(eq(users.is_deleted, 0)),
          db.select({ id: clubs.id }).from(clubs).where(eq(clubs.is_deleted, 0)),
          db.select({ status: achievements.status, score: achievements.score }).from(achievements),
          db
            .select({ club_id: clubMentors.club_id })
            .from(clubMentors)
            .where(eq(clubMentors.is_active, 1)),
          db
            .select({
              id: activityLogs.id,
              actor_name: activityLogs.actor_name,
              scope: activityLogs.scope,
              action_type: activityLogs.action_type,
              summary: activityLogs.summary,
              created_at: activityLogs.created_at,
            })
            .from(activityLogs)
            .orderBy(desc(activityLogs.created_at))
            .limit(20),
        ]),
      );

      const students = allUsers.filter((u) => u.role === 'student');
      const totalStudents = students.length;
      const activeStudents = students.filter((u) => u.is_active === 1).length;
      const totalMentors = allUsers.filter((u) => u.role === 'mentor').length;
      const totalClubs = activeClubs.length;

      let approvedAchievements = 0;
      let pendingAchievements = 0;
      let totalPointsAwarded = 0;
      for (const a of allAchievements) {
        if (a.status === 'Approved') {
          approvedAchievements++;
          totalPointsAwarded += Number(a.score || 0);
        } else if (a.status === 'Pending') {
          pendingAchievements++;
        }
      }

      const clubsWithMentorSet = new Set(activeMentors.map((m) => m.club_id));
      const clubsWithoutMentors = activeClubs.filter((c) => !clubsWithMentorSet.has(c.id)).length;
      const deactivatedStudents = totalStudents - activeStudents;

      const pendingTasks = [
        { taskName: 'Pending Achievement Reviews (Awaiting Mentors)', count: pendingAchievements },
        { taskName: 'Clubs Without Assigned Mentors', count: clubsWithoutMentors },
        { taskName: 'Deactivated Student Accounts', count: deactivatedStudents },
      ];

      res.json({
        statistics: {
          totalStudents,
          activeStudents,
          totalMentors,
          totalClubs,
          totalAchievements: allAchievements.length,
          approvedAchievements,
          pendingAchievements,
          totalPointsAwarded,
        },
        recentActivities,
        pendingTasks,
      });
    }),
  );

  router.get(
    '/admin/activities',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (_req, res) => {
      const activities = await runDbQuery('admin.activities', () =>
        db
          .select({
            id: activityLogs.id,
            actor_name: activityLogs.actor_name,
            scope: activityLogs.scope,
            action_type: activityLogs.action_type,
            summary: activityLogs.summary,
            created_at: activityLogs.created_at,
          })
          .from(activityLogs)
          .orderBy(desc(activityLogs.created_at))
          .limit(300),
      );
      res.json({ activities });
    }),
  );

  // =========================================================================
  // 7.2 Student Management
  // =========================================================================

  router.get(
    '/admin/students',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const search = safeStr(req.query.search, 120).toLowerCase();
      const status = safeStr(req.query.status, 20);
      const clubId = req.query.clubId ? Number(req.query.clubId) : null;

      const conditions = [eq(users.role, 'student'), eq(users.is_deleted, 0)];
      if (status === 'active') conditions.push(eq(users.is_active, 1));
      if (status === 'inactive') conditions.push(eq(users.is_active, 0));
      if (search) {
        const pattern = `%${search}%`;
        conditions.push(
          or(
            ilike(users.full_name, pattern),
            ilike(users.institutional_id, pattern),
            ilike(users.email, pattern),
          )!,
        );
      }

      const [studentRows, approvedAchievements, activeMemberships] = await runDbQuery('admin.students.list', () =>
        Promise.all([
          db
            .select({
              id: users.id,
              institutional_id: users.institutional_id,
              email: users.email,
              full_name: users.full_name,
              department: users.department,
              batch_year: users.batch_year,
              avatar_id: users.avatar_id,
              is_active: users.is_active,
              created_at: users.created_at,
            })
            .from(users)
            .where(and(...conditions))
            .orderBy(asc(users.full_name)),
          db
            .select({ student_id: achievements.student_id, score: achievements.score })
            .from(achievements)
            .where(eq(achievements.status, 'Approved')),
          db
            .select({ student_id: clubMembers.student_id, club_id: clubMembers.club_id })
            .from(clubMembers)
            .where(eq(clubMembers.is_active, 1)),
        ]),
      );

      const pointsMap = new Map<number, number>();
      for (const a of approvedAchievements) {
        pointsMap.set(a.student_id, (pointsMap.get(a.student_id) || 0) + Number(a.score || 0));
      }

      const clubCountMap = new Map<number, number>();
      const inTargetClub = new Set<number>();
      for (const m of activeMemberships) {
        clubCountMap.set(m.student_id, (clubCountMap.get(m.student_id) || 0) + 1);
        if (clubId && m.club_id === clubId) inTargetClub.add(m.student_id);
      }

      const filtered =
        clubId && Number.isInteger(clubId)
          ? studentRows.filter((s) => inTargetClub.has(s.id))
          : studentRows;

      res.json({
        students: filtered.map((s) => ({
          ...s,
          totalPoints: pointsMap.get(s.id) || 0,
          clubCount: clubCountMap.get(s.id) || 0,
        })),
      });
    }),
  );

  router.get(
    '/admin/students/:id',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const [student] = await runDbQuery('admin.students.get', () =>
        db
          .select({
            id: users.id,
            institutional_id: users.institutional_id,
            email: users.email,
            full_name: users.full_name,
            department: users.department,
            batch_year: users.batch_year,
            avatar_id: users.avatar_id,
            is_active: users.is_active,
            created_at: users.created_at,
            updated_at: users.updated_at,
          })
          .from(users)
          .where(and(eq(users.id, id), eq(users.role, 'student'), eq(users.is_deleted, 0)))
          .limit(1),
      );
      if (!student) {
        return res.status(404).json({ error: 'Student not found.' });
      }

      const [studentClubs, studentAchievements, identityAudit, overallBoard] = await Promise.all([
        runDbQuery('admin.students.clubs', () =>
          db
            .select({
              id: clubs.id,
              name: clubs.name,
              category: clubs.category,
              joined_at: clubMembers.joined_at,
            })
            .from(clubMembers)
            .innerJoin(clubs, eq(clubs.id, clubMembers.club_id))
            .where(
              and(
                eq(clubMembers.student_id, id),
                eq(clubMembers.is_active, 1),
                eq(clubs.is_deleted, 0),
              ),
            ),
        ),
        runDbQuery('admin.students.achievements', () =>
          db
            .select({
              id: achievements.id,
              club_name_snapshot: achievements.club_name_snapshot,
              title: achievements.title,
              category: achievements.category,
              achievement_date: achievements.achievement_date,
              submission_date: achievements.submission_date,
              status: achievements.status,
              score: achievements.score,
              rejection_reason: achievements.rejection_reason,
              reviewed_by_name_snapshot: achievements.reviewed_by_name_snapshot,
            })
            .from(achievements)
            .where(eq(achievements.student_id, id))
            .orderBy(desc(achievements.submission_date)),
        ),
        runDbQuery('admin.students.audit', () =>
          db
            .select({
              id: auditLogs.id,
              actor_name: auditLogs.actor_name,
              action: auditLogs.action,
              field_changed: auditLogs.field_changed,
              old_value: auditLogs.old_value,
              new_value: auditLogs.new_value,
              details: auditLogs.details,
              created_at: auditLogs.created_at,
            })
            .from(auditLogs)
            .where(and(eq(auditLogs.entity_type, 'student'), eq(auditLogs.entity_id, id)))
            .orderBy(desc(auditLogs.created_at)),
        ),
        computeLeaderboard(),
      ]);

      const myRank = overallBoard.find((r) => r.studentId === id);

      res.json({
        student,
        rank: myRank?.rank ?? overallBoard.length,
        totalPoints: myRank?.score ?? 0,
        clubs: studentClubs,
        achievements: studentAchievements,
        identityAudit,
      });
    }),
  );

  router.post(
    '/admin/students',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const institutionalId = safeStr(req.body?.institutionalId, 60);
      const email = safeStr(req.body?.email, 160);
      const fullName = safeStr(req.body?.fullName, 120);
      const department = safeStr(req.body?.department, 120);
      const batchYear = safeStr(req.body?.batchYear, 40);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!institutionalId || !isValidEmail(email) || !fullName || password.length < 8) {
        return res.status(400).json({
          error: 'PW ID, valid College Email, Full Name, and Password (min 8 chars) are required.',
        });
      }

      const [dup] = await runDbQuery('admin.students.dup', () =>
        db
          .select({ id: users.id })
          .from(users)
          .where(
            or(
              sql`lower(${users.institutional_id}) = lower(${institutionalId})`,
              sql`lower(${users.email}) = lower(${email})`,
            ),
          )
          .limit(1),
      );
      if (dup) {
        return res.status(409).json({ error: 'A user with this PW ID or College Email already exists.' });
      }

      const now = new Date().toISOString();
      const [inserted] = await runDbQuery('admin.students.create', () =>
        db
          .insert(users)
          .values({
            role: 'student',
            institutional_id: institutionalId,
            email,
            full_name: fullName,
            department: department || 'School of Technology',
            batch_year: batchYear || '2026-2030',
            avatar_id: 'avatar_1',
            password_hash: hashPassword(password),
            is_active: 1,
            is_deleted: 0,
            created_at: now,
            updated_at: now,
          })
          .returning({ id: users.id }),
      );

      await writeAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        actorRole: 'admin',
        entityType: 'student',
        entityId: inserted.id,
        action: 'STUDENT_REGISTERED',
        details: `Registered student ${fullName} (${institutionalId})`,
      });
      await writeActivityLog({
        userId: inserted.id,
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        scope: 'admin',
        actionType: 'STUDENT_REGISTERED',
        summary: `Registered student ${fullName} (${institutionalId})`,
      });
      await notifyAllAdmins(
        'New Student Registration',
        `${fullName} (${institutionalId}) was registered by ${req.user!.full_name}.`,
        'account',
      );

      res.status(201).json({ id: inserted.id });
    }),
  );

  router.post(
    '/admin/students/bulk',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
      if (rows.length === 0) {
        return res.status(400).json({ error: 'No student rows provided for bulk registration.' });
      }

      const succeeded: Array<{ institutionalId: string; fullName: string; email: string }> = [];
      const failed: Array<{ rowNumber: number; identifier: string; reason: string }> = [];
      const now = new Date().toISOString();

      for (let idx = 0; idx < rows.length; idx++) {
        const row = rows[idx];
        const institutionalId = safeStr(row.institutionalId ?? row.pwId ?? row['PW ID'], 60);
        const email = safeStr(row.email ?? row['College Email'], 160);
        const fullName = safeStr(row.fullName ?? row.name ?? row['Full Name'], 120);
        const department = safeStr(row.department ?? row['Department'], 120) || 'School of Technology';
        const batchYear = safeStr(row.batchYear ?? row['Batch'], 40) || '2026-2030';
        const password =
          typeof (row.password ?? row['Initial Password']) === 'string'
            ? String(row.password ?? row['Initial Password']).trim()
            : '';

        if (!institutionalId || !isValidEmail(email) || !fullName || password.length < 8) {
          failed.push({
            rowNumber: idx + 1,
            identifier: institutionalId || email || `Row ${idx + 1}`,
            reason: 'Missing required fields or password shorter than 8 characters.',
          });
          continue;
        }

        const [dup] = await runDbQuery('admin.students.bulkDup', () =>
          db
            .select({ id: users.id })
            .from(users)
            .where(
              or(
                sql`lower(${users.institutional_id}) = lower(${institutionalId})`,
                sql`lower(${users.email}) = lower(${email})`,
              ),
            )
            .limit(1),
        );
        if (dup) {
          failed.push({
            rowNumber: idx + 1,
            identifier: institutionalId,
            reason: 'PW ID or College Email already exists.',
          });
          continue;
        }

        await runDbQuery('admin.students.bulkInsert', () =>
          db.insert(users).values({
            role: 'student',
            institutional_id: institutionalId,
            email,
            full_name: fullName,
            department,
            batch_year: batchYear,
            avatar_id: 'avatar_1',
            password_hash: hashPassword(password),
            is_active: 1,
            is_deleted: 0,
            created_at: now,
            updated_at: now,
          }),
        );

        succeeded.push({ institutionalId, fullName, email });
      }

      if (succeeded.length > 0) {
        await writeActivityLog({
          actorId: req.user!.id,
          actorName: req.user!.full_name,
          scope: 'admin',
          actionType: 'STUDENTS_BULK_REGISTERED',
          summary: `Bulk registered ${succeeded.length} student account(s)`,
        });
        await notifyAllAdmins(
          'New Student Registration',
          `${succeeded.length} student account(s) were registered via bulk upload by ${req.user!.full_name}.`,
          'account',
        );
      }

      res.json({ succeeded, failed });
    }),
  );

  router.patch(
    '/admin/students/:id',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const [existing] = await runDbQuery('admin.students.patchFind', () =>
        db
          .select()
          .from(users)
          .where(and(eq(users.id, id), eq(users.role, 'student'), eq(users.is_deleted, 0)))
          .limit(1),
      );
      if (!existing) return res.status(404).json({ error: 'Student not found.' });

      const institutionalId = safeStr(req.body?.institutionalId, 60) || existing.institutional_id;
      const email = safeStr(req.body?.email, 160) || existing.email;
      const fullName = safeStr(req.body?.fullName, 120) || existing.full_name;
      const department = safeStr(req.body?.department, 120);
      const batchYear = safeStr(req.body?.batchYear, 40);

      if (!isValidEmail(email)) {
        return res.status(400).json({ error: 'Please provide a valid College Email address.' });
      }

      const [dup] = await runDbQuery('admin.students.patchDup', () =>
        db
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              ne(users.id, id),
              or(
                sql`lower(${users.institutional_id}) = lower(${institutionalId})`,
                sql`lower(${users.email}) = lower(${email})`,
              ),
            ),
          )
          .limit(1),
      );
      if (dup) {
        return res.status(409).json({
          error: 'PW ID or College Email is already assigned to another account.',
        });
      }

      const now = new Date().toISOString();
      await runDbQuery('admin.students.patchUpdate', () =>
        db
          .update(users)
          .set({
            institutional_id: institutionalId,
            email,
            full_name: fullName,
            department,
            batch_year: batchYear,
            updated_at: now,
          })
          .where(eq(users.id, id)),
      );

      if (institutionalId !== existing.institutional_id) {
        await writeAuditLog({
          actorId: req.user!.id,
          actorName: req.user!.full_name,
          actorRole: 'admin',
          entityType: 'student',
          entityId: id,
          action: 'STUDENT_PW_ID_CHANGED',
          fieldChanged: 'institutional_id',
          oldValue: existing.institutional_id,
          newValue: institutionalId,
          details: `Updated PW ID for ${fullName}`,
        });
      }
      if (email.toLowerCase() !== existing.email.toLowerCase()) {
        await writeAuditLog({
          actorId: req.user!.id,
          actorName: req.user!.full_name,
          actorRole: 'admin',
          entityType: 'student',
          entityId: id,
          action: 'STUDENT_EMAIL_CHANGED',
          fieldChanged: 'email',
          oldValue: existing.email,
          newValue: email,
          details: `Updated College Email for ${fullName}`,
        });
      }

      res.json({ success: true });
    }),
  );

  router.post(
    '/admin/students/:id/status',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const isActive = req.body?.isActive ? 1 : 0;
      const [existing] = await runDbQuery('admin.students.statusFind', () =>
        db
          .select({ id: users.id, full_name: users.full_name })
          .from(users)
          .where(and(eq(users.id, id), eq(users.role, 'student'), eq(users.is_deleted, 0)))
          .limit(1),
      );
      if (!existing) return res.status(404).json({ error: 'Student not found.' });

      await runDbQuery('admin.students.statusUpdate', () =>
        db
          .update(users)
          .set({ is_active: isActive, updated_at: new Date().toISOString() })
          .where(eq(users.id, id)),
      );
      if (!isActive) await invalidateUserSessions(id);

      await writeAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        actorRole: 'admin',
        entityType: 'student',
        entityId: id,
        action: isActive ? 'STUDENT_ACTIVATED' : 'STUDENT_DEACTIVATED',
        details: `${isActive ? 'Activated' : 'Deactivated'} student account ${existing.full_name}`,
      });

      res.json({ success: true });
    }),
  );

  router.post(
    '/admin/students/:id/reset-password',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      if (newPassword.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      }
      const [existing] = await runDbQuery('admin.students.resetFind', () =>
        db
          .select({ id: users.id, full_name: users.full_name })
          .from(users)
          .where(and(eq(users.id, id), eq(users.role, 'student'), eq(users.is_deleted, 0)))
          .limit(1),
      );
      if (!existing) return res.status(404).json({ error: 'Student not found.' });

      await runDbQuery('admin.students.resetUpdate', () =>
        db
          .update(users)
          .set({ password_hash: hashPassword(newPassword), updated_at: new Date().toISOString() })
          .where(eq(users.id, id)),
      );
      await invalidateUserSessions(id);

      await writeAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        actorRole: 'admin',
        entityType: 'student',
        entityId: id,
        action: 'STUDENT_PASSWORD_RESET',
        details: `Reset password for ${existing.full_name}; active sessions invalidated.`,
      });

      res.json({ success: true });
    }),
  );

  router.post(
    '/admin/students/:id/clubs',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const studentId = Number(req.params.id);
      const clubId = Number(req.body?.clubId);
      const action = req.body?.action === 'remove' ? 'remove' : 'add';

      const [[student], [club]] = await runDbQuery('admin.students.clubsFind', () =>
        Promise.all([
          db
            .select({ id: users.id, institutional_id: users.institutional_id })
            .from(users)
            .where(and(eq(users.id, studentId), eq(users.role, 'student'), eq(users.is_deleted, 0)))
            .limit(1),
          db
            .select({ id: clubs.id, name: clubs.name })
            .from(clubs)
            .where(and(eq(clubs.id, clubId), eq(clubs.is_deleted, 0)))
            .limit(1),
        ]),
      );
      if (!student || !club) return res.status(404).json({ error: 'Student or club not found.' });

      const result = await processBulkClubMembership({
        clubId: club.id,
        clubName: club.name,
        action,
        identifiers: [student.institutional_id],
        actor: req.user!,
      });
      if (result.failed.length > 0) {
        return res.status(400).json({ error: result.failed[0].reason });
      }
      res.json({ success: true });
    }),
  );

  // =========================================================================
  // 7.3 Club Management
  // =========================================================================

  router.get(
    '/admin/clubs',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (_req, res) => {
      const [clubRows, activeMembers, activeMentorAssignments, approvedAchievements] =
        await runDbQuery('admin.clubs.list', () =>
          Promise.all([
            db.select().from(clubs).orderBy(asc(clubs.is_deleted), asc(clubs.name)),
            db
              .select({ club_id: clubMembers.club_id })
              .from(clubMembers)
              .where(eq(clubMembers.is_active, 1)),
            db
              .select({
                club_id: clubMentors.club_id,
                id: users.id,
                institutional_id: users.institutional_id,
                full_name: users.full_name,
              })
              .from(clubMentors)
              .innerJoin(users, eq(users.id, clubMentors.mentor_id))
              .where(and(eq(clubMentors.is_active, 1), eq(users.is_deleted, 0))),
            db
              .select({ club_id: achievements.club_id, score: achievements.score })
              .from(achievements)
              .where(eq(achievements.status, 'Approved')),
          ]),
        );

      const memberCountMap = new Map<number, number>();
      for (const m of activeMembers) {
        memberCountMap.set(m.club_id, (memberCountMap.get(m.club_id) || 0) + 1);
      }

      const mentorMap = new Map<number, Array<{ id: number; institutional_id: string; full_name: string }>>();
      for (const a of activeMentorAssignments) {
        const list = mentorMap.get(a.club_id) || [];
        list.push({ id: a.id, institutional_id: a.institutional_id, full_name: a.full_name });
        mentorMap.set(a.club_id, list);
      }

      const approvedCountMap = new Map<number, number>();
      const totalPointsMap = new Map<number, number>();
      for (const a of approvedAchievements) {
        approvedCountMap.set(a.club_id, (approvedCountMap.get(a.club_id) || 0) + 1);
        totalPointsMap.set(a.club_id, (totalPointsMap.get(a.club_id) || 0) + Number(a.score || 0));
      }

      res.json({
        clubs: clubRows.map((c) => {
          const mentors = mentorMap.get(c.id) || [];
          return {
            id: c.id,
            name: c.name,
            description: c.description,
            category: c.category,
            is_deleted: c.is_deleted,
            deleted_at: c.deleted_at,
            created_at: c.created_at,
            memberCount: memberCountMap.get(c.id) || 0,
            mentorCount: mentors.length,
            approvedCount: approvedCountMap.get(c.id) || 0,
            totalPoints: totalPointsMap.get(c.id) || 0,
            mentors,
          };
        }),
      });
    }),
  );

  router.post(
    '/admin/clubs',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const name = safeStr(req.body?.name, 120);
      const description = safeStr(req.body?.description, 800);
      const category = safeStr(req.body?.category, 80);

      if (!name || !description || !category) {
        return res.status(400).json({ error: 'Club Name, Description, and Category are required.' });
      }
      const now = new Date().toISOString();
      const [inserted] = await runDbQuery('admin.clubs.create', () =>
        db
          .insert(clubs)
          .values({ name, description, category, is_deleted: 0, created_at: now, updated_at: now })
          .returning({ id: clubs.id }),
      );

      await writeAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        actorRole: 'admin',
        entityType: 'club',
        entityId: inserted.id,
        action: 'CLUB_CREATED',
        details: `Created club "${name}" (${category})`,
      });
      await writeActivityLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        scope: 'admin',
        actionType: 'CLUB_CREATED',
        summary: `Created club "${name}" in category ${category}`,
        clubId: inserted.id,
      });
      res.status(201).json({ id: inserted.id });
    }),
  );

  router.patch(
    '/admin/clubs/:id',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const [existing] = await runDbQuery('admin.clubs.patchFind', () =>
        db.select().from(clubs).where(and(eq(clubs.id, id), eq(clubs.is_deleted, 0))).limit(1),
      );
      if (!existing) return res.status(404).json({ error: 'Club not found.' });

      const name = safeStr(req.body?.name, 120) || existing.name;
      const description = safeStr(req.body?.description, 800) || existing.description;
      const category = safeStr(req.body?.category, 80) || existing.category;

      await runDbQuery('admin.clubs.patchUpdate', () =>
        db
          .update(clubs)
          .set({ name, description, category, updated_at: new Date().toISOString() })
          .where(eq(clubs.id, id)),
      );

      await writeAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        actorRole: 'admin',
        entityType: 'club',
        entityId: id,
        action: 'CLUB_UPDATED',
        details: `Updated club "${name}"`,
      });
      res.json({ success: true });
    }),
  );

  router.delete(
    '/admin/clubs/:id',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const [existing] = await runDbQuery('admin.clubs.deleteFind', () =>
        db
          .select({ id: clubs.id, name: clubs.name })
          .from(clubs)
          .where(and(eq(clubs.id, id), eq(clubs.is_deleted, 0)))
          .limit(1),
      );
      if (!existing) return res.status(404).json({ error: 'Club not found.' });

      const now = new Date().toISOString();
      await runDbQuery('admin.clubs.softDelete', () =>
        db.transaction(async (tx) => {
          await tx
            .update(clubs)
            .set({ is_deleted: 1, deleted_at: now, updated_at: now })
            .where(eq(clubs.id, id));
          await tx
            .update(clubMembers)
            .set({ is_active: 0, removed_at: now })
            .where(and(eq(clubMembers.club_id, id), eq(clubMembers.is_active, 1)));
          await tx
            .update(clubMentors)
            .set({ is_active: 0, removed_at: now })
            .where(and(eq(clubMentors.club_id, id), eq(clubMentors.is_active, 1)));
          await tx
            .update(publicLeaderboardLinks)
            .set({ is_active: 0, revoked_at: now })
            .where(
              and(
                eq(publicLeaderboardLinks.scope_type, 'club'),
                eq(publicLeaderboardLinks.club_id, id),
                eq(publicLeaderboardLinks.is_active, 1),
              ),
            );
        }),
      );

      await writeAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        actorRole: 'admin',
        entityType: 'club',
        entityId: id,
        action: 'CLUB_DELETED',
        details: `Archived club "${existing.name}"; historical achievement records preserved.`,
      });
      await writeActivityLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        scope: 'admin',
        actionType: 'CLUB_DELETED',
        summary: `Deleted club "${existing.name}" (historical records preserved)`,
        clubId: id,
      });
      res.json({ success: true });
    }),
  );

  router.get(
    '/admin/clubs/:id/members',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const clubId = Number(req.params.id);
      const [memberRows, clubApproved] = await runDbQuery('admin.clubs.members', () =>
        Promise.all([
          db
            .select({
              id: users.id,
              institutional_id: users.institutional_id,
              full_name: users.full_name,
              email: users.email,
              department: users.department,
              joined_at: clubMembers.joined_at,
            })
            .from(clubMembers)
            .innerJoin(users, eq(users.id, clubMembers.student_id))
            .where(
              and(
                eq(clubMembers.club_id, clubId),
                eq(clubMembers.is_active, 1),
                eq(users.is_deleted, 0),
              ),
            )
            .orderBy(asc(users.full_name)),
          db
            .select({ student_id: achievements.student_id, score: achievements.score })
            .from(achievements)
            .where(and(eq(achievements.club_id, clubId), eq(achievements.status, 'Approved'))),
        ]),
      );

      const ptsMap = new Map<number, number>();
      for (const a of clubApproved) {
        ptsMap.set(a.student_id, (ptsMap.get(a.student_id) || 0) + Number(a.score || 0));
      }

      res.json({
        members: memberRows.map((m) => ({
          ...m,
          clubPoints: ptsMap.get(m.id) || 0,
        })),
      });
    }),
  );

  router.post(
    '/admin/clubs/:id/members/bulk',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const clubId = Number(req.params.id);
      const [club] = await runDbQuery('admin.clubs.bulkFind', () =>
        db
          .select({ id: clubs.id, name: clubs.name })
          .from(clubs)
          .where(and(eq(clubs.id, clubId), eq(clubs.is_deleted, 0)))
          .limit(1),
      );
      if (!club) return res.status(404).json({ error: 'Club not found.' });

      const action = req.body?.action === 'remove' ? 'remove' : 'add';
      const identifiers = Array.isArray(req.body?.identifiers) ? req.body.identifiers : [];
      const result = await processBulkClubMembership({
        clubId,
        clubName: club.name,
        action,
        identifiers,
        actor: req.user!,
      });
      res.json(result);
    }),
  );

  router.post(
    '/admin/clubs/:id/mentors',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const clubId = Number(req.params.id);
      const mentorId = Number(req.body?.mentorId);
      const replaceMentorId = req.body?.replaceMentorId ? Number(req.body.replaceMentorId) : null;
      const action = safeStr(req.body?.action, 20) || 'add';

      const [club] = await runDbQuery('admin.clubs.mentorFindClub', () =>
        db
          .select({ id: clubs.id, name: clubs.name })
          .from(clubs)
          .where(and(eq(clubs.id, clubId), eq(clubs.is_deleted, 0)))
          .limit(1),
      );
      if (!club) return res.status(404).json({ error: 'Club not found.' });

      const now = new Date().toISOString();

      if (action === 'remove') {
        await runDbQuery('admin.clubs.mentorRemove', () =>
          db
            .update(clubMentors)
            .set({ is_active: 0, removed_at: now })
            .where(
              and(
                eq(clubMentors.club_id, clubId),
                eq(clubMentors.mentor_id, mentorId),
                eq(clubMentors.is_active, 1),
              ),
            ),
        );
        await writeAuditLog({
          actorId: req.user!.id,
          actorName: req.user!.full_name,
          actorRole: 'admin',
          entityType: 'club',
          entityId: clubId,
          action: 'CLUB_MENTOR_REMOVED',
          details: `Removed mentor ID #${mentorId} from ${club.name}`,
        });
        return res.json({ success: true });
      }

      const [mentor] = await runDbQuery('admin.clubs.mentorFindUser', () =>
        db
          .select({ id: users.id, full_name: users.full_name })
          .from(users)
          .where(
            and(
              eq(users.id, mentorId),
              eq(users.role, 'mentor'),
              eq(users.is_active, 1),
              eq(users.is_deleted, 0),
            ),
          )
          .limit(1),
      );
      if (!mentor) {
        return res.status(400).json({ error: 'Selected mentor account is invalid or inactive.' });
      }

      await runDbQuery('admin.clubs.mentorAssignTx', () =>
        db.transaction(async (tx) => {
          if (action === 'replace' && replaceMentorId) {
            await tx
              .update(clubMentors)
              .set({ is_active: 0, removed_at: now })
              .where(
                and(
                  eq(clubMentors.club_id, clubId),
                  eq(clubMentors.mentor_id, replaceMentorId),
                  eq(clubMentors.is_active, 1),
                ),
              );
          }
          const [already] = await tx
            .select({ id: clubMentors.id })
            .from(clubMentors)
            .where(
              and(
                eq(clubMentors.club_id, clubId),
                eq(clubMentors.mentor_id, mentorId),
                eq(clubMentors.is_active, 1),
              ),
            )
            .limit(1);
          if (!already) {
            await tx.insert(clubMentors).values({
              club_id: clubId,
              mentor_id: mentorId,
              assigned_at: now,
              is_active: 1,
            });
          }
        }),
      );

      await createNotification({
        recipientId: mentor.id,
        title: 'Club Assignment Updated',
        body: `You have been assigned as a mentor for ${club.name}.`,
        category: 'club',
      });

      await writeAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        actorRole: 'admin',
        entityType: 'club',
        entityId: clubId,
        action: action === 'replace' ? 'CLUB_MENTOR_REPLACED' : 'CLUB_MENTOR_ASSIGNED',
        details: `Assigned ${mentor.full_name} to ${club.name}`,
      });

      res.json({ success: true });
    }),
  );

  // =========================================================================
  // 7.4 Mentor Management
  // =========================================================================

  router.get(
    '/admin/mentors',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (_req, res) => {
      const [mentorRows, assignments] = await runDbQuery('admin.mentors.list', () =>
        Promise.all([
          db
            .select({
              id: users.id,
              institutional_id: users.institutional_id,
              email: users.email,
              full_name: users.full_name,
              department: users.department,
              is_active: users.is_active,
              created_at: users.created_at,
            })
            .from(users)
            .where(and(eq(users.role, 'mentor'), eq(users.is_deleted, 0)))
            .orderBy(asc(users.full_name)),
          db
            .select({
              mentor_id: clubMentors.mentor_id,
              id: clubs.id,
              name: clubs.name,
            })
            .from(clubMentors)
            .innerJoin(clubs, eq(clubs.id, clubMentors.club_id))
            .where(and(eq(clubMentors.is_active, 1), eq(clubs.is_deleted, 0))),
        ]),
      );

      const clubMap = new Map<number, Array<{ id: number; name: string }>>();
      for (const a of assignments) {
        const arr = clubMap.get(a.mentor_id) || [];
        arr.push({ id: a.id, name: a.name });
        clubMap.set(a.mentor_id, arr);
      }

      res.json({
        mentors: mentorRows.map((m) => ({
          ...m,
          assignedClubs: clubMap.get(m.id) || [],
        })),
      });
    }),
  );

  router.post(
    '/admin/mentors',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const institutionalId = safeStr(req.body?.institutionalId, 60);
      const email = safeStr(req.body?.email, 160);
      const fullName = safeStr(req.body?.fullName, 120);
      const department = safeStr(req.body?.department, 120);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const clubIds: number[] = Array.isArray(req.body?.clubIds)
        ? req.body.clubIds.map(Number).filter(Number.isInteger)
        : [];

      if (!institutionalId || !isValidEmail(email) || !fullName || password.length < 8) {
        return res.status(400).json({
          error:
            'Unique Mentor ID, valid College Email, Full Name, and initial Password (min 8 chars) are required.',
        });
      }

      const [dup] = await runDbQuery('admin.mentors.dup', () =>
        db
          .select({ id: users.id })
          .from(users)
          .where(
            or(
              sql`lower(${users.institutional_id}) = lower(${institutionalId})`,
              sql`lower(${users.email}) = lower(${email})`,
            ),
          )
          .limit(1),
      );
      if (dup) {
        return res.status(409).json({ error: 'Mentor ID or College Email already exists.' });
      }

      const now = new Date().toISOString();
      const newId = await runDbQuery('admin.mentors.createTx', () =>
        db.transaction(async (tx) => {
          const [inserted] = await tx
            .insert(users)
            .values({
              role: 'mentor',
              institutional_id: institutionalId,
              email,
              full_name: fullName,
              department: department || 'Faculty',
              batch_year: '',
              avatar_id: 'avatar_1',
              password_hash: hashPassword(password),
              is_active: 1,
              is_deleted: 0,
              created_at: now,
              updated_at: now,
            })
            .returning({ id: users.id });

          if (clubIds.length > 0) {
            const validClubs = await tx
              .select({ id: clubs.id })
              .from(clubs)
              .where(and(inArray(clubs.id, clubIds), eq(clubs.is_deleted, 0)));
            if (validClubs.length > 0) {
              await tx.insert(clubMentors).values(
                validClubs.map((c) => ({
                  club_id: c.id,
                  mentor_id: inserted.id,
                  assigned_at: now,
                  is_active: 1,
                })),
              );
            }
          }
          return inserted.id;
        }),
      );

      await writeAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        actorRole: 'admin',
        entityType: 'mentor',
        entityId: newId,
        action: 'MENTOR_CREATED',
        details: `Created mentor ${fullName} (${institutionalId})`,
      });
      await writeActivityLog({
        userId: newId,
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        scope: 'admin',
        actionType: 'MENTOR_CREATED',
        summary: `Created mentor account ${fullName} (${institutionalId})`,
      });
      await notifyAllAdmins(
        'New Mentor Account Created',
        `Mentor ${fullName} (${institutionalId}) was created by ${req.user!.full_name}.`,
        'account',
      );

      res.status(201).json({ id: newId });
    }),
  );

  router.patch(
    '/admin/mentors/:id',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const [existing] = await runDbQuery('admin.mentors.patchFind', () =>
        db
          .select()
          .from(users)
          .where(and(eq(users.id, id), eq(users.role, 'mentor'), eq(users.is_deleted, 0)))
          .limit(1),
      );
      if (!existing) return res.status(404).json({ error: 'Mentor not found.' });

      const institutionalId = safeStr(req.body?.institutionalId, 60) || existing.institutional_id;
      const email = safeStr(req.body?.email, 160) || existing.email;
      const fullName = safeStr(req.body?.fullName, 120) || existing.full_name;
      const department = safeStr(req.body?.department, 120);

      if (!isValidEmail(email)) return res.status(400).json({ error: 'Provide a valid College Email.' });
      const [dup] = await runDbQuery('admin.mentors.patchDup', () =>
        db
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              ne(users.id, id),
              or(
                sql`lower(${users.institutional_id}) = lower(${institutionalId})`,
                sql`lower(${users.email}) = lower(${email})`,
              ),
            ),
          )
          .limit(1),
      );
      if (dup) return res.status(409).json({ error: 'Mentor ID or College Email is already in use.' });

      await runDbQuery('admin.mentors.patchUpdate', () =>
        db
          .update(users)
          .set({
            institutional_id: institutionalId,
            email,
            full_name: fullName,
            department,
            updated_at: new Date().toISOString(),
          })
          .where(eq(users.id, id)),
      );
      res.json({ success: true });
    }),
  );

  router.post(
    '/admin/mentors/:id/reassign-and-status',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const mode = safeStr(req.body?.mode, 20);
      const reassignments: Record<string, number> = req.body?.reassignments || {};

      const [mentor] = await runDbQuery('admin.mentors.reassignFind', () =>
        db
          .select()
          .from(users)
          .where(and(eq(users.id, id), eq(users.role, 'mentor'), eq(users.is_deleted, 0)))
          .limit(1),
      );
      if (!mentor) return res.status(404).json({ error: 'Mentor not found.' });

      const now = new Date().toISOString();

      if (mode === 'reactivate') {
        await runDbQuery('admin.mentors.reactivate', () =>
          db.update(users).set({ is_active: 1, updated_at: now }).where(eq(users.id, id)),
        );
        await writeAuditLog({
          actorId: req.user!.id,
          actorName: req.user!.full_name,
          actorRole: 'admin',
          entityType: 'mentor',
          entityId: id,
          action: 'MENTOR_REACTIVATED',
          details: `Reactivated mentor ${mentor.full_name}`,
        });
        return res.json({ success: true });
      }

      if (!['deactivate', 'delete'].includes(mode)) {
        return res.status(400).json({ error: 'Invalid mode.' });
      }

      const activeAssignments = await runDbQuery('admin.mentors.activeAssignments', () =>
        db
          .select({
            id: clubMentors.id,
            club_id: clubMentors.club_id,
            club_name: clubs.name,
          })
          .from(clubMentors)
          .innerJoin(clubs, eq(clubs.id, clubMentors.club_id))
          .where(
            and(
              eq(clubMentors.mentor_id, id),
              eq(clubMentors.is_active, 1),
              eq(clubs.is_deleted, 0),
            ),
          ),
      );

      for (const a of activeAssignments) {
        const replacementId = Number(reassignments[String(a.club_id)]);
        if (!replacementId || replacementId === id) {
          return res.status(400).json({
            error: `All assigned clubs must be reassigned before mentor ${mode}. Missing valid replacement mentor for "${a.club_name}".`,
          });
        }
        const [rep] = await runDbQuery('admin.mentors.verifyReplacement', () =>
          db
            .select({ id: users.id })
            .from(users)
            .where(
              and(
                eq(users.id, replacementId),
                eq(users.role, 'mentor'),
                eq(users.is_active, 1),
                eq(users.is_deleted, 0),
              ),
            )
            .limit(1),
        );
        if (!rep) {
          return res.status(400).json({
            error: `Replacement mentor for "${a.club_name}" is invalid or inactive.`,
          });
        }
      }

      await runDbQuery('admin.mentors.reassignTx', () =>
        db.transaction(async (tx) => {
          for (const a of activeAssignments) {
            const replacementId = Number(reassignments[String(a.club_id)]);
            await tx
              .update(clubMentors)
              .set({ is_active: 0, removed_at: now })
              .where(eq(clubMentors.id, a.id));

            const [already] = await tx
              .select({ id: clubMentors.id })
              .from(clubMentors)
              .where(
                and(
                  eq(clubMentors.club_id, a.club_id),
                  eq(clubMentors.mentor_id, replacementId),
                  eq(clubMentors.is_active, 1),
                ),
              )
              .limit(1);
            if (!already) {
              await tx.insert(clubMentors).values({
                club_id: a.club_id,
                mentor_id: replacementId,
                assigned_at: now,
                is_active: 1,
              });
            }
          }

          if (mode === 'deactivate') {
            await tx.update(users).set({ is_active: 0, updated_at: now }).where(eq(users.id, id));
          } else {
            await tx
              .update(users)
              .set({ is_active: 0, is_deleted: 1, updated_at: now })
              .where(eq(users.id, id));
          }
          await tx.update(sessions).set({ revoked: 1 }).where(eq(sessions.user_id, id));
        }),
      );

      await writeAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        actorRole: 'admin',
        entityType: 'mentor',
        entityId: id,
        action: mode === 'deactivate' ? 'MENTOR_DEACTIVATED' : 'MENTOR_DELETED',
        details: `${mode === 'deactivate' ? 'Deactivated' : 'Permanently deleted'} mentor ${mentor.full_name} after reassigning ${activeAssignments.length} club(s); historical records preserved.`,
      });

      res.json({ success: true });
    }),
  );

  // =========================================================================
  // 7.5 Achievement Management
  // =========================================================================

  router.get(
    '/admin/achievements',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const status = safeStr(req.query.status, 20);
      const clubId = req.query.clubId ? Number(req.query.clubId) : null;
      const category = safeStr(req.query.category, 20);
      const achievementDate = safeStr(req.query.achievementDate, 20);
      const search = safeStr(req.query.search, 120).toLowerCase();

      const conditions: any[] = [];
      if (status && ['Pending', 'Approved', 'Rejected', 'Cancelled'].includes(status)) {
        conditions.push(eq(achievements.status, status));
      }
      if (clubId && Number.isInteger(clubId)) {
        conditions.push(eq(achievements.club_id, clubId));
      }
      if (category && ['On-campus', 'Off-campus'].includes(category)) {
        conditions.push(eq(achievements.category, category));
      }
      if (achievementDate && isValidDateStr(achievementDate)) {
        conditions.push(eq(achievements.achievement_date, achievementDate));
      }
      if (search) {
        const pattern = `%${search}%`;
        conditions.push(
          or(
            ilike(achievements.title, pattern),
            ilike(users.full_name, pattern),
            ilike(users.institutional_id, pattern),
          ),
        );
      }

      const [achievementRows, audits] = await runDbQuery('admin.achievements.list', () =>
        Promise.all([
          db
            .select({
              id: achievements.id,
              student_id: achievements.student_id,
              club_id: achievements.club_id,
              club_name_snapshot: achievements.club_name_snapshot,
              title: achievements.title,
              description: achievements.description,
              category: achievements.category,
              achievement_date: achievements.achievement_date,
              submission_date: achievements.submission_date,
              status: achievements.status,
              score: achievements.score,
              rejection_reason: achievements.rejection_reason,
              reviewed_by_mentor_id: achievements.reviewed_by_mentor_id,
              reviewed_by_name_snapshot: achievements.reviewed_by_name_snapshot,
              reviewed_at: achievements.reviewed_at,
              cancelled_at: achievements.cancelled_at,
              dedupe_key: achievements.dedupe_key,
              created_at: achievements.created_at,
              updated_at: achievements.updated_at,
              student_name: users.full_name,
              student_pw_id: users.institutional_id,
            })
            .from(achievements)
            .innerJoin(users, eq(users.id, achievements.student_id))
            .where(conditions.length > 0 ? and(...conditions) : undefined)
            .orderBy(desc(achievements.submission_date), desc(achievements.id)),
          db
            .select({
              id: auditLogs.id,
              entity_id: auditLogs.entity_id,
              actor_name: auditLogs.actor_name,
              field_changed: auditLogs.field_changed,
              old_value: auditLogs.old_value,
              new_value: auditLogs.new_value,
              details: auditLogs.details,
              created_at: auditLogs.created_at,
            })
            .from(auditLogs)
            .where(eq(auditLogs.entity_type, 'achievement'))
            .orderBy(desc(auditLogs.created_at))
            .limit(100),
        ]),
      );

      res.json({ achievements: achievementRows, audits });
    }),
  );

  router.patch(
    '/admin/achievements/:id',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const [existing] = await runDbQuery('admin.achievements.find', () =>
        db.select().from(achievements).where(eq(achievements.id, id)).limit(1),
      );
      if (!existing) return res.status(404).json({ error: 'Achievement not found.' });

      if (existing.status !== 'Approved') {
        return res.status(403).json({
          error:
            'Admins can only modify Approved achievements. Pending, Rejected, and Cancelled records cannot be edited.',
        });
      }

      const title = safeStr(req.body?.title, 180) || existing.title;
      const description = safeStr(req.body?.description, 1500) || existing.description;
      const category = ['On-campus', 'Off-campus'].includes(req.body?.category)
        ? req.body.category
        : existing.category;
      const achievementDate = isValidDateStr(safeStr(req.body?.achievementDate, 20))
        ? safeStr(req.body?.achievementDate, 20)
        : existing.achievement_date;
      const score = Number(req.body?.score);
      const reason = safeStr(req.body?.auditReason, 300);

      const maxScore = category === 'On-campus' ? 20 : 50;
      if (!Number.isInteger(score) || score < 0 || score > maxScore) {
        return res.status(400).json({
          error: `Score must be a whole number between 0 and ${maxScore} for ${category}.`,
        });
      }
      if (!reason) {
        return res.status(400).json({
          error: 'An audit reason is required for every administrative modification.',
        });
      }

      const now = new Date().toISOString();
      const dedupeKey = normalizeDedupeKey(existing.student_id, existing.club_id, title, achievementDate);

      await runDbQuery('admin.achievements.update', () =>
        db
          .update(achievements)
          .set({
            title,
            description,
            category,
            achievement_date: achievementDate,
            score,
            dedupe_key: dedupeKey,
            updated_at: now,
          })
          .where(and(eq(achievements.id, id), eq(achievements.status, 'Approved'))),
      );

      const changes: Array<[string, string, string]> = [];
      if (title !== existing.title) changes.push(['title', existing.title, title]);
      if (description !== existing.description) changes.push(['description', existing.description, description]);
      if (category !== existing.category) changes.push(['category', existing.category, category]);
      if (achievementDate !== existing.achievement_date) {
        changes.push(['achievement_date', existing.achievement_date, achievementDate]);
      }
      if (score !== existing.score) changes.push(['score', String(existing.score), String(score)]);
      if (changes.length === 0) {
        changes.push(['details', 'No field delta', 'Confirmed record']);
      }

      for (const [field, oldV, newV] of changes) {
        await writeAuditLog({
          actorId: req.user!.id,
          actorName: req.user!.full_name,
          actorRole: 'admin',
          entityType: 'achievement',
          entityId: id,
          action: 'APPROVED_ACHIEVEMENT_EDITED',
          fieldChanged: field,
          oldValue: oldV,
          newValue: newV,
          details: reason,
        });
      }

      await writeActivityLog({
        userId: existing.student_id,
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        scope: 'admin',
        actionType: 'ACHIEVEMENT_EDITED',
        summary: `Edited approved achievement "${title}" (${reason})`,
        clubId: existing.club_id,
      });

      res.json({ success: true });
    }),
  );

  // =========================================================================
  // 7.6 Leaderboard & Analytics + Public Link Management
  // =========================================================================

  router.get(
    '/admin/analytics',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const range = safeStr(req.query.range, 30) || 'academic_year';
      const customStart = safeStr(req.query.startDate, 20);
      const customEnd = safeStr(req.query.endDate, 20);
      const clubA = req.query.clubA ? Number(req.query.clubA) : null;
      const clubB = req.query.clubB ? Number(req.query.clubB) : null;

      const now = new Date();
      let startIso = new Date(now.getFullYear(), 0, 1).toISOString().slice(0, 10);
      let endIso = now.toISOString().slice(0, 10);

      if (range === '30d') {
        const d = new Date(now);
        d.setDate(d.getDate() - 30);
        startIso = d.toISOString().slice(0, 10);
      } else if (range === '6m') {
        const d = new Date(now);
        d.setMonth(d.getMonth() - 6);
        startIso = d.toISOString().slice(0, 10);
      } else if (range === 'academic_year') {
        const d = new Date(now);
        d.setMonth(d.getMonth() - 12);
        startIso = d.toISOString().slice(0, 10);
      } else if (range === 'custom' && isValidDateStr(customStart) && isValidDateStr(customEnd)) {
        startIso = customStart;
        endIso = customEnd;
      }

      const leaderboardClubId = req.query.leaderboardClubId
        ? Number(req.query.leaderboardClubId)
        : undefined;

      const [windowAchievements, allClubs, leaderboardEntries, publicLinks] = await Promise.all([
        runDbQuery('admin.analytics.achievements', () =>
          db
            .select({
              achievement_date: achievements.achievement_date,
              status: achievements.status,
              score: achievements.score,
              student_id: achievements.student_id,
              category: achievements.category,
              club_id: achievements.club_id,
            })
            .from(achievements)
            .where(
              and(
                gte(achievements.achievement_date, startIso),
                lte(achievements.achievement_date, endIso),
              ),
            ),
        ),
        runDbQuery('admin.analytics.clubs', () =>
          db
            .select({ id: clubs.id, name: clubs.name, category: clubs.category })
            .from(clubs)
            .where(eq(clubs.is_deleted, 0))
            .orderBy(asc(clubs.name)),
        ),
        computeLeaderboard(leaderboardClubId),
        runDbQuery('admin.analytics.publicLinks', () =>
          db
            .select({
              id: publicLeaderboardLinks.id,
              scope_type: publicLeaderboardLinks.scope_type,
              club_id: publicLeaderboardLinks.club_id,
              token: publicLeaderboardLinks.token,
              created_at: publicLeaderboardLinks.created_at,
              club_name: clubs.name,
            })
            .from(publicLeaderboardLinks)
            .leftJoin(clubs, eq(clubs.id, publicLeaderboardLinks.club_id))
            .where(eq(publicLeaderboardLinks.is_active, 1))
            .orderBy(desc(publicLeaderboardLinks.scope_type), asc(clubs.name)),
        ),
      ]);

      // Monthly Growth aggregation
      const monthMap = new Map<
        string,
        { totalSubmissions: number; approvedCount: number; pointsAwarded: number; students: Set<number> }
      >();
      const catMap = new Map<string, { totalCount: number; approvedCount: number; totalPoints: number }>();

      for (const a of windowAchievements) {
        const month = a.achievement_date.slice(0, 7);
        const mEntry = monthMap.get(month) || {
          totalSubmissions: 0,
          approvedCount: 0,
          pointsAwarded: 0,
          students: new Set<number>(),
        };
        mEntry.totalSubmissions++;
        mEntry.students.add(a.student_id);
        if (a.status === 'Approved') {
          mEntry.approvedCount++;
          mEntry.pointsAwarded += Number(a.score || 0);
        }
        monthMap.set(month, mEntry);

        const cEntry = catMap.get(a.category) || { totalCount: 0, approvedCount: 0, totalPoints: 0 };
        cEntry.totalCount++;
        if (a.status === 'Approved') {
          cEntry.approvedCount++;
          cEntry.totalPoints += Number(a.score || 0);
        }
        catMap.set(a.category, cEntry);
      }

      const monthlyGrowth = Array.from(monthMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, v]) => ({
          month,
          totalSubmissions: v.totalSubmissions,
          approvedCount: v.approvedCount,
          pointsAwarded: v.pointsAwarded,
          uniqueStudents: v.students.size,
        }));

      const categoryBreakdown = Array.from(catMap.entries()).map(([category, v]) => ({
        category,
        totalCount: v.totalCount,
        approvedCount: v.approvedCount,
        totalPoints: v.totalPoints,
      }));

      const selectedClubA = clubA || allClubs[0]?.id || null;
      const selectedClubB = clubB || allClubs[1]?.id || null;

      let clubComparison: any[] = [];
      if (selectedClubA && selectedClubB && selectedClubA !== selectedClubB) {
        const getClubMetrics = (cid: number) => {
          const club = allClubs.find((c) => c.id === cid);
          let totalPoints = 0;
          let approvedCount = 0;
          let onCampusPoints = 0;
          let offCampusPoints = 0;
          const contributors = new Set<number>();
          for (const a of windowAchievements) {
            if (a.club_id === cid && a.status === 'Approved') {
              const pts = Number(a.score || 0);
              totalPoints += pts;
              approvedCount++;
              contributors.add(a.student_id);
              if (a.category === 'On-campus') onCampusPoints += pts;
              if (a.category === 'Off-campus') offCampusPoints += pts;
            }
          }
          return {
            clubId: cid,
            clubName: club?.name || `Club #${cid}`,
            totalPoints,
            approvedCount,
            onCampusPoints,
            offCampusPoints,
            activeContributors: contributors.size,
          };
        };
        clubComparison = [getClubMetrics(selectedClubA), getClubMetrics(selectedClubB)];
      }

      const leaderboardRows = leaderboardEntries.map((r) => ({
        rank: r.rank,
        studentName: r.studentName,
        avatarId: r.avatarId,
        score: r.score,
      }));

      res.json({
        dateWindow: { startIso, endIso, range },
        monthlyGrowth,
        categoryBreakdown,
        clubComparison,
        clubs: allClubs,
        selectedClubA,
        selectedClubB,
        leaderboardRows,
        publicLinks,
      });
    }),
  );

  router.post(
    '/admin/public-links/generate',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const scopeType = req.body?.scopeType === 'club' ? 'club' : 'overall';
      const clubId = scopeType === 'club' ? Number(req.body?.clubId) : null;

      if (scopeType === 'club') {
        const [exists] = await runDbQuery('admin.publicLinks.findClub', () =>
          db
            .select({ id: clubs.id })
            .from(clubs)
            .where(and(eq(clubs.id, clubId!), eq(clubs.is_deleted, 0)))
            .limit(1),
        );
        if (!exists) return res.status(400).json({ error: 'Valid active club is required.' });
      }

      const now = new Date().toISOString();
      const newToken = `pwioi-${crypto.randomBytes(12).toString('hex')}`;

      await runDbQuery('admin.publicLinks.generateTx', () =>
        db.transaction(async (tx) => {
          if (scopeType === 'overall') {
            await tx
              .update(publicLeaderboardLinks)
              .set({ is_active: 0, revoked_at: now })
              .where(
                and(
                  eq(publicLeaderboardLinks.scope_type, 'overall'),
                  eq(publicLeaderboardLinks.is_active, 1),
                ),
              );
          } else {
            await tx
              .update(publicLeaderboardLinks)
              .set({ is_active: 0, revoked_at: now })
              .where(
                and(
                  eq(publicLeaderboardLinks.scope_type, 'club'),
                  eq(publicLeaderboardLinks.club_id, clubId!),
                  eq(publicLeaderboardLinks.is_active, 1),
                ),
              );
          }
          await tx.insert(publicLeaderboardLinks).values({
            scope_type: scopeType,
            club_id: clubId,
            token: newToken,
            is_active: 1,
            created_by: req.user!.id,
            created_at: now,
          });
        }),
      );

      await writeAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        actorRole: 'admin',
        entityType: 'public_link',
        entityId: clubId,
        action: 'PUBLIC_LINK_GENERATED',
        details: `Generated active public leaderboard link for ${scopeType === 'overall' ? 'Overall College' : `Club #${clubId}`}`,
      });

      res.json({ token: newToken });
    }),
  );

  router.post(
    '/admin/public-links/revoke',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const scopeType = req.body?.scopeType === 'club' ? 'club' : 'overall';
      const clubId = scopeType === 'club' ? Number(req.body?.clubId) : null;
      const now = new Date().toISOString();

      await runDbQuery('admin.publicLinks.revoke', () =>
        scopeType === 'overall'
          ? db
              .update(publicLeaderboardLinks)
              .set({ is_active: 0, revoked_at: now })
              .where(
                and(
                  eq(publicLeaderboardLinks.scope_type, 'overall'),
                  eq(publicLeaderboardLinks.is_active, 1),
                ),
              )
          : db
              .update(publicLeaderboardLinks)
              .set({ is_active: 0, revoked_at: now })
              .where(
                and(
                  eq(publicLeaderboardLinks.scope_type, 'club'),
                  eq(publicLeaderboardLinks.club_id, clubId!),
                  eq(publicLeaderboardLinks.is_active, 1),
                ),
              ),
      );

      await writeAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        actorRole: 'admin',
        entityType: 'public_link',
        entityId: clubId,
        action: 'PUBLIC_LINK_REVOKED',
        details: `Revoked public leaderboard link for ${scopeType === 'overall' ? 'Overall College' : `Club #${clubId}`}`,
      });

      res.json({ success: true });
    }),
  );

  // =========================================================================
  // 7.7 System & Security Settings
  // =========================================================================

  router.get(
    '/admin/settings',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (_req, res) => {
      const nowIso = new Date().toISOString();
      const [[settings], admins, backupRows, recentAudits, activeSessions] = await runDbQuery(
        'admin.settings.get',
        () =>
          Promise.all([
            db.select().from(collegeSettings).where(eq(collegeSettings.id, 1)).limit(1),
            db
              .select({
                id: users.id,
                institutional_id: users.institutional_id,
                email: users.email,
                full_name: users.full_name,
                department: users.department,
                is_active: users.is_active,
                created_at: users.created_at,
              })
              .from(users)
              .where(and(eq(users.role, 'admin'), eq(users.is_deleted, 0)))
              .orderBy(asc(users.institutional_id)),
            db
              .select({
                id: backups.id,
                filename: backups.filename,
                backup_type: backups.backup_type,
                status: backups.status,
                size_bytes: backups.size_bytes,
                record_counts_json: backups.record_counts_json,
                created_by_name: backups.created_by_name,
                notes: backups.notes,
                created_at: backups.created_at,
              })
              .from(backups)
              .orderBy(desc(backups.created_at))
              .limit(30),
            db
              .select({
                id: auditLogs.id,
                actor_name: auditLogs.actor_name,
                actor_role: auditLogs.actor_role,
                entity_type: auditLogs.entity_type,
                action: auditLogs.action,
                field_changed: auditLogs.field_changed,
                old_value: auditLogs.old_value,
                new_value: auditLogs.new_value,
                details: auditLogs.details,
                created_at: auditLogs.created_at,
              })
              .from(auditLogs)
              .orderBy(desc(auditLogs.created_at))
              .limit(60),
            db
              .select({ id: sessions.id })
              .from(sessions)
              .where(and(eq(sessions.revoked, 0), gte(sessions.expires_at, nowIso))),
          ]),
      );

      res.json({
        settings,
        admins,
        backups: backupRows.map((b) => ({
          ...b,
          record_counts: JSON.parse(b.record_counts_json || '{}'),
        })),
        recentAudits,
        activeSessionsCount: activeSessions.length,
      });
    }),
  );

  router.patch(
    '/admin/settings',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const [current] = await runDbQuery('admin.settings.find', () =>
        db.select().from(collegeSettings).where(eq(collegeSettings.id, 1)).limit(1),
      );
      if (!current) return res.status(404).json({ error: 'College settings record missing.' });

      const collegeName = safeStr(req.body?.college_name, 140) || current.college_name;
      const rawLogo = safeStr(req.body?.college_logo_url, 400);
      const collegeLogoUrl = rawLogo && isValidSafeUrl(rawLogo) ? rawLogo : current.college_logo_url;
      const academicYear = safeStr(req.body?.academic_year, 40) || current.academic_year;
      const dateFormat = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'].includes(req.body?.date_format)
        ? req.body.date_format
        : current.date_format;
      const timeFormat = ['12h', '24h'].includes(req.body?.time_format)
        ? req.body.time_format
        : current.time_format;
      const timezone = safeStr(req.body?.timezone, 60) || current.timezone;
      const retentionDays = Math.min(
        Math.max(Number(req.body?.retention_days || current.retention_days), 30),
        3650,
      );

      const [updated] = await runDbQuery('admin.settings.update', () =>
        db
          .update(collegeSettings)
          .set({
            college_name: collegeName,
            college_logo_url: collegeLogoUrl,
            academic_year: academicYear,
            date_format: dateFormat,
            time_format: timeFormat,
            timezone,
            retention_days: retentionDays,
            updated_at: new Date().toISOString(),
          })
          .where(eq(collegeSettings.id, 1))
          .returning(),
      );

      await writeAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        actorRole: 'admin',
        entityType: 'settings',
        entityId: 1,
        action: 'SETTINGS_UPDATED',
        details: `Updated college settings / preferences (${collegeName}, AY ${academicYear})`,
      });

      res.json({ settings: updated });
    }),
  );

  // Admin Account Management
  router.post(
    '/admin/admins',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const institutionalId = safeStr(req.body?.institutionalId, 60);
      const email = safeStr(req.body?.email, 160);
      const fullName = safeStr(req.body?.fullName, 120);
      const department = safeStr(req.body?.department, 120);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!institutionalId || !isValidEmail(email) || !fullName || password.length < 8) {
        return res.status(400).json({
          error: 'Unique Admin ID, valid College Email, Full Name, and Password (min 8 chars) are required.',
        });
      }

      const [dup] = await runDbQuery('admin.admins.dup', () =>
        db
          .select({ id: users.id })
          .from(users)
          .where(
            or(
              sql`lower(${users.institutional_id}) = lower(${institutionalId})`,
              sql`lower(${users.email}) = lower(${email})`,
            ),
          )
          .limit(1),
      );
      if (dup) return res.status(409).json({ error: 'Admin ID or College Email already exists.' });

      const now = new Date().toISOString();
      const [inserted] = await runDbQuery('admin.admins.create', () =>
        db
          .insert(users)
          .values({
            role: 'admin',
            institutional_id: institutionalId,
            email,
            full_name: fullName,
            department: department || 'Administration',
            batch_year: '',
            avatar_id: 'avatar_1',
            password_hash: hashPassword(password),
            is_active: 1,
            is_deleted: 0,
            created_at: now,
            updated_at: now,
          })
          .returning({ id: users.id }),
      );

      await writeAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        actorRole: 'admin',
        entityType: 'admin_account',
        entityId: inserted.id,
        action: 'ADMIN_CREATED',
        details: `Created admin account ${fullName} (${institutionalId})`,
      });
      res.status(201).json({ id: inserted.id });
    }),
  );

  router.patch(
    '/admin/admins/:id',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const [existing] = await runDbQuery('admin.admins.patchFind', () =>
        db
          .select()
          .from(users)
          .where(and(eq(users.id, id), eq(users.role, 'admin'), eq(users.is_deleted, 0)))
          .limit(1),
      );
      if (!existing) return res.status(404).json({ error: 'Admin account not found.' });

      const institutionalId = safeStr(req.body?.institutionalId, 60) || existing.institutional_id;
      const email = safeStr(req.body?.email, 160) || existing.email;
      const fullName = safeStr(req.body?.fullName, 120) || existing.full_name;
      const department = safeStr(req.body?.department, 120);

      if (!isValidEmail(email)) return res.status(400).json({ error: 'Valid College Email is required.' });
      const [dup] = await runDbQuery('admin.admins.patchDup', () =>
        db
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              ne(users.id, id),
              or(
                sql`lower(${users.institutional_id}) = lower(${institutionalId})`,
                sql`lower(${users.email}) = lower(${email})`,
              ),
            ),
          )
          .limit(1),
      );
      if (dup) return res.status(409).json({ error: 'Admin ID or College Email already exists.' });

      await runDbQuery('admin.admins.patchUpdate', () =>
        db
          .update(users)
          .set({
            institutional_id: institutionalId,
            email,
            full_name: fullName,
            department,
            updated_at: new Date().toISOString(),
          })
          .where(eq(users.id, id)),
      );
      res.json({ success: true });
    }),
  );

  router.post(
    '/admin/admins/:id/status',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const isActive = req.body?.isActive ? 1 : 0;
      if (id === req.user!.id && !isActive) {
        return res.status(400).json({ error: 'You cannot deactivate your own active session account.' });
      }
      const activeAdmins = await runDbQuery('admin.admins.countActive', () =>
        db
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.role, 'admin'), eq(users.is_active, 1), eq(users.is_deleted, 0))),
      );
      if (!isActive && activeAdmins.length <= 1) {
        return res.status(400).json({ error: 'At least one active Admin account must remain.' });
      }
      await runDbQuery('admin.admins.statusUpdate', () =>
        db
          .update(users)
          .set({ is_active: isActive, updated_at: new Date().toISOString() })
          .where(and(eq(users.id, id), eq(users.role, 'admin'))),
      );
      if (!isActive) await invalidateUserSessions(id);
      res.json({ success: true });
    }),
  );

  router.post(
    '/admin/admins/:id/reset-password',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      if (newPassword.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters.' });
      }
      await runDbQuery('admin.admins.resetPassword', () =>
        db
          .update(users)
          .set({ password_hash: hashPassword(newPassword), updated_at: new Date().toISOString() })
          .where(and(eq(users.id, id), eq(users.role, 'admin'))),
      );
      await invalidateUserSessions(id);
      await writeAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        actorRole: 'admin',
        entityType: 'admin_account',
        entityId: id,
        action: 'ADMIN_PASSWORD_RESET',
        details: `Reset admin password for account #${id}; sessions invalidated.`,
      });
      res.json({ success: true });
    }),
  );

  router.delete(
    '/admin/admins/:id',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (id === req.user!.id) {
        return res.status(400).json({ error: 'You cannot delete your own currently logged-in Admin account.' });
      }
      const activeAdmins = await runDbQuery('admin.admins.countBeforeDelete', () =>
        db
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.role, 'admin'), eq(users.is_active, 1), eq(users.is_deleted, 0))),
      );
      if (activeAdmins.length <= 1) {
        return res.status(400).json({ error: 'Cannot delete the last remaining Admin account.' });
      }
      await runDbQuery('admin.admins.softDelete', () =>
        db
          .update(users)
          .set({ is_active: 0, is_deleted: 1, updated_at: new Date().toISOString() })
          .where(and(eq(users.id, id), eq(users.role, 'admin'))),
      );
      await invalidateUserSessions(id);
      res.json({ success: true });
    }),
  );

  // =========================================================================
  // Data Management: Backups, Restore, Retention, Export
  // =========================================================================

  router.post(
    '/admin/backups',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const notes = safeStr(req.body?.notes, 200);
      try {
        const backup = await createJsonBackupSnapshot(
          req.user!.id,
          req.user!.full_name,
          'manual',
          notes,
        );
        await notifyAllAdmins(
          'Database Backup Succeeded',
          `Manual backup ${backup.filename} (${Math.round(backup.size_bytes / 1024)} KB) was created by ${req.user!.full_name}.`,
          'backup',
        );
        await writeAuditLog({
          actorId: req.user!.id,
          actorName: req.user!.full_name,
          actorRole: 'admin',
          entityType: 'backup',
          entityId: backup.id,
          action: 'MANUAL_BACKUP_CREATED',
          details: `Created manual backup ${backup.filename}`,
        });
        res.status(201).json({ backup });
      } catch (error: any) {
        await notifyAllAdmins(
          'Database Backup Failed',
          `Manual backup attempt failed: ${error?.message || 'Unknown error'}`,
          'backup',
        );
        res.status(500).json({ error: 'Backup creation failed. Please retry.' });
      }
    }),
  );

  router.get(
    '/admin/backups/:id/download',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const [row] = await runDbQuery('admin.backups.downloadFind', () =>
        db.select({ filename: backups.filename }).from(backups).where(eq(backups.id, id)).limit(1),
      );
      if (!row) return res.status(404).json({ error: 'Backup record not found.' });
      try {
        const filePath = resolveSafeBackupPath(row.filename);
        if (!fs.existsSync(filePath)) {
          return res.status(404).json({ error: 'Backup file not found on storage.' });
        }
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="${row.filename}"`);
        res.sendFile(filePath);
      } catch {
        res.status(400).json({ error: 'Invalid backup file path.' });
      }
    }),
  );

  router.post(
    '/admin/backups/:id/restore',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const [row] = await runDbQuery('admin.backups.restoreFind', () =>
        db.select({ filename: backups.filename }).from(backups).where(eq(backups.id, id)).limit(1),
      );
      if (!row) return res.status(404).json({ error: 'Backup record not found.' });

      try {
        const filePath = resolveSafeBackupPath(row.filename);
        if (!fs.existsSync(filePath)) {
          return res.status(404).json({ error: 'Backup file missing on storage.' });
        }

        const safetyBackup = await createJsonBackupSnapshot(
          req.user!.id,
          req.user!.full_name,
          'pre_restore_safety',
          `Automatic safety snapshot prior to restoring ${row.filename}`,
        );

        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        const data = parsed?.data;
        if (!data || !Array.isArray(data.users) || !Array.isArray(data.clubs)) {
          throw new Error('Backup archive format is invalid or corrupted.');
        }

        await restoreFromBackupData(data);

        await notifyAllAdmins(
          'Data Restoration Succeeded',
          `Database restored from ${row.filename} by ${req.user!.full_name}. Safety backup saved as ${safetyBackup.filename}.`,
          'backup',
        );
        await writeAuditLog({
          actorId: req.user!.id,
          actorName: req.user!.full_name,
          actorRole: 'admin',
          entityType: 'backup',
          entityId: id,
          action: 'DATA_RESTORED',
          details: `Restored from ${row.filename}; safety snapshot ${safetyBackup.filename} preserved.`,
        });

        res.json({ success: true, safetyBackup });
      } catch (error: any) {
        await notifyAllAdmins(
          'Data Restoration Failed',
          `Data restoration failed: ${error?.message || 'Unknown error'}`,
          'backup',
        );
        res.status(500).json({ error: error?.message || 'Data restoration failed.' });
      }
    }),
  );

  router.post(
    '/admin/retention/apply',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const [settings] = await runDbQuery('admin.retention.getSettings', () =>
        db
          .select({ retention_days: collegeSettings.retention_days })
          .from(collegeSettings)
          .where(eq(collegeSettings.id, 1))
          .limit(1),
      );
      const retentionDays = Number(settings?.retention_days || 365);
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - retentionDays);
      const cutoffIso = cutoff.toISOString();
      const nowIso = new Date().toISOString();

      const [deletedNotifs, deletedSessions] = await runDbQuery('admin.retention.delete', () =>
        Promise.all([
          db
            .delete(notifications)
            .where(and(eq(notifications.is_dismissed, 1), lt(notifications.created_at, cutoffIso)))
            .returning({ id: notifications.id }),
          db
            .delete(sessions)
            .where(
              and(
                or(eq(sessions.revoked, 1), lt(sessions.expires_at, nowIso)),
                lt(sessions.created_at, cutoffIso),
              ),
            )
            .returning({ id: sessions.id }),
        ]),
      );

      await writeAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        actorRole: 'admin',
        entityType: 'retention',
        action: 'RETENTION_POLICY_APPLIED',
        details: `Cleaned ${deletedNotifs.length} dismissed notification(s) and ${deletedSessions.length} expired session(s) older than ${retentionDays} days. Historical achievements & audit logs preserved.`,
      });

      res.json({
        success: true,
        deletedNotifications: deletedNotifs.length,
        deletedExpiredSessions: deletedSessions.length,
        retentionDays,
      });
    }),
  );

  router.get(
    '/admin/export-data',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (_req, res) => {
      const [[settings], studentRows, mentorRows, clubRows, achievementRows] = await runDbQuery(
        'admin.exportData',
        () =>
          Promise.all([
            db.select().from(collegeSettings).where(eq(collegeSettings.id, 1)).limit(1),
            db
              .select({
                id: users.id,
                institutional_id: users.institutional_id,
                email: users.email,
                full_name: users.full_name,
                department: users.department,
                batch_year: users.batch_year,
                is_active: users.is_active,
                created_at: users.created_at,
              })
              .from(users)
              .where(and(eq(users.role, 'student'), eq(users.is_deleted, 0))),
            db
              .select({
                id: users.id,
                institutional_id: users.institutional_id,
                email: users.email,
                full_name: users.full_name,
                department: users.department,
                is_active: users.is_active,
                created_at: users.created_at,
              })
              .from(users)
              .where(and(eq(users.role, 'mentor'), eq(users.is_deleted, 0))),
            db
              .select({
                id: clubs.id,
                name: clubs.name,
                description: clubs.description,
                category: clubs.category,
                is_deleted: clubs.is_deleted,
                created_at: clubs.created_at,
              })
              .from(clubs),
            db
              .select({
                id: achievements.id,
                student_id: achievements.student_id,
                club_id: achievements.club_id,
                club_name_snapshot: achievements.club_name_snapshot,
                title: achievements.title,
                category: achievements.category,
                achievement_date: achievements.achievement_date,
                submission_date: achievements.submission_date,
                status: achievements.status,
                score: achievements.score,
                rejection_reason: achievements.rejection_reason,
                reviewed_by_name_snapshot: achievements.reviewed_by_name_snapshot,
                reviewed_at: achievements.reviewed_at,
              })
              .from(achievements),
          ]),
      );

      const payload = {
        exportedAt: new Date().toISOString(),
        collegeSettings: settings ?? null,
        students: studentRows,
        mentors: mentorRows,
        clubs: clubRows,
        achievements: achievementRows,
      };
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', 'attachment; filename="pw_ioi_ecosystem_export.json"');
      res.send(JSON.stringify(payload, null, 2));
    }),
  );
}
