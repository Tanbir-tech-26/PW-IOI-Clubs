import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { and, asc, desc, eq, ilike, inArray, like, ne, or, sql } from 'drizzle-orm';
import {
  achievements,
  activityLogs,
  clubMembers,
  clubMentors,
  clubs,
  collegeSettings,
  notifications,
  publicLeaderboardLinks,
  sessions,
  users,
} from '../src/db/schema.ts';
import { linkOrSyncFirebaseUser } from '../src/db/users.ts';
import { adminAuth } from '../src/lib/firebase-admin.ts';
import { registerAdminRoutes } from './adminRoutes.ts';
import {
  AuthedRequest,
  computeLeaderboard,
  createNotification,
  createSessionForUser,
  invalidateUserSessions,
  notifyAllAdmins,
  notifyClubMentors,
  requireAuth,
  requireRole,
  writeActivityLog,
  writeAuditLog,
} from './auth.ts';
import { db, hashPassword, normalizeDedupeKey, runDbQuery, verifyPassword } from './db.ts';

const ALLOWED_AVATARS = new Set(
  Array.from({ length: 30 }, (_, idx) => `avatar_${idx + 1}`),
);

const GENERIC_LOGIN_ERROR = 'Invalid credentials. Please check your ID/email and password.';

type AsyncRoute = (req: AuthedRequest, res: Response, next: NextFunction) => Promise<any>;

function asyncHandler(fn: AsyncRoute) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as AuthedRequest, res, next)).catch((error: any) => {
      console.error('Route handler error:', error);
      if (!res.headersSent) {
        res.status(500).json({ error: error?.message || 'An unexpected server error occurred.' });
      }
    });
  };
}

function isValidDateStr(val: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

function safeStr(val: unknown, maxLen = 500): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function createApiRouter() {
  const router = express.Router();

  // =========================================================================
  // 1. PUBLIC & AUTHENTICATION ROUTES
  // =========================================================================

  router.get(
    '/public/settings',
    asyncHandler(async (_req, res) => {
      const [settings] = await runDbQuery('public.settings', () =>
        db
          .select({
            college_name: collegeSettings.college_name,
            college_logo_url: collegeSettings.college_logo_url,
            academic_year: collegeSettings.academic_year,
            date_format: collegeSettings.date_format,
            time_format: collegeSettings.time_format,
            timezone: collegeSettings.timezone,
          })
          .from(collegeSettings)
          .where(eq(collegeSettings.id, 1))
          .limit(1),
      );
      res.json({ settings: settings ?? null });
    }),
  );

  router.get(
    '/auth/bootstrap-status',
    asyncHandler(async (_req, res) => {
      const hasEnvPasscode = Boolean((process.env.ADMIN_INITIAL_PASSCODE || '').trim());
      const [primaryAdminRows, claimedAdmins] = await runDbQuery('auth.bootstrapStatus', () =>
        Promise.all([
          db
            .select({ password_hash: users.password_hash })
            .from(users)
            .where(and(eq(users.institutional_id, 'ADM-001'), eq(users.role, 'admin')))
            .limit(1),
          db
            .select({ id: users.id })
            .from(users)
            .where(and(eq(users.role, 'admin'), ne(users.password_hash, 'UNCLAIMED'))),
        ]),
      );
      const primaryAdmin = primaryAdminRows[0];
      const needsBootstrap =
        !hasEnvPasscode &&
        (!primaryAdmin || primaryAdmin.password_hash === 'UNCLAIMED') &&
        claimedAdmins.length === 0;
      res.json({ needsBootstrap, hasEnvPasscode });
    }),
  );

  router.post(
    '/auth/bootstrap',
    asyncHandler(async (req, res) => {
      const hasEnvPasscode = Boolean((process.env.ADMIN_INITIAL_PASSCODE || '').trim());
      if (hasEnvPasscode) {
        return res
          .status(403)
          .json({ error: 'Bootstrap is disabled because ADMIN_INITIAL_PASSCODE is configured.' });
      }
      const claimedAdmins = await runDbQuery('auth.bootstrapCheck', () =>
        db
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.role, 'admin'), ne(users.password_hash, 'UNCLAIMED'))),
      );
      if (claimedAdmins.length > 0) {
        return res.status(403).json({ error: 'Initial campus setup has already been completed.' });
      }

      const adminPassword = typeof req.body?.adminPassword === 'string' ? req.body.adminPassword : '';
      const portalStarterPassword =
        typeof req.body?.portalStarterPassword === 'string' &&
        req.body.portalStarterPassword.length > 0
          ? req.body.portalStarterPassword
          : adminPassword;

      if (adminPassword.length < 8) {
        return res.status(400).json({ error: 'Admin password must be at least 8 characters long.' });
      }
      if (portalStarterPassword.length < 8) {
        return res.status(400).json({
          error: 'Starter password for seeded accounts must be at least 8 characters long.',
        });
      }

      const adminHash = hashPassword(adminPassword);
      const starterHash = hashPassword(portalStarterPassword);
      const now = new Date().toISOString();

      await runDbQuery('auth.bootstrapTx', () =>
        db.transaction(async (tx) => {
          await tx
            .update(users)
            .set({ password_hash: adminHash, updated_at: now })
            .where(and(eq(users.role, 'admin'), eq(users.password_hash, 'UNCLAIMED')));
          await tx
            .update(users)
            .set({ password_hash: starterHash, updated_at: now })
            .where(
              and(inArray(users.role, ['student', 'mentor']), eq(users.password_hash, 'UNCLAIMED')),
            );
        }),
      );

      const [adminUser] = await runDbQuery('auth.bootstrapAdminFetch', () =>
        db
          .select({
            id: users.id,
            role: users.role,
            institutional_id: users.institutional_id,
            email: users.email,
            full_name: users.full_name,
            department: users.department,
            batch_year: users.batch_year,
            avatar_id: users.avatar_id,
            is_active: users.is_active,
          })
          .from(users)
          .where(eq(users.institutional_id, 'ADM-001'))
          .limit(1),
      );

      if (!adminUser) {
        return res.status(500).json({ error: 'Primary admin record missing.' });
      }

      await writeAuditLog({
        actorId: adminUser.id,
        actorName: adminUser.full_name,
        actorRole: 'admin',
        entityType: 'system',
        entityId: adminUser.id,
        action: 'INITIAL_BOOTSTRAP_CLAIMED',
        details: 'Initial admin credentials claimed and seeded campus accounts initialized.',
      });

      const session = await createSessionForUser(adminUser.id);
      res.json({ token: session.token, expiresAt: session.expiresAt, user: adminUser });
    }),
  );

  router.post(
    '/auth/login',
    asyncHandler(async (req, res) => {
      const identifier = safeStr(req.body?.identifier, 160);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const portalRole = safeStr(req.body?.role, 20);

      if (!identifier || !password) {
        return res.status(401).json({ error: GENERIC_LOGIN_ERROR });
      }

      const [user] = await runDbQuery('auth.loginLookup', () =>
        db
          .select()
          .from(users)
          .where(
            and(
              eq(users.is_deleted, 0),
              or(
                sql`lower(${users.institutional_id}) = lower(${identifier})`,
                sql`lower(${users.email}) = lower(${identifier})`,
              ),
            ),
          )
          .limit(1),
      );

      if (!user || user.is_active !== 1) {
        return res.status(401).json({ error: GENERIC_LOGIN_ERROR });
      }

      if (
        portalRole &&
        ['student', 'mentor', 'admin'].includes(portalRole) &&
        user.role !== portalRole
      ) {
        return res.status(401).json({ error: GENERIC_LOGIN_ERROR });
      }

      const envPasscode = (process.env.ADMIN_INITIAL_PASSCODE || '').trim();
      let valid = false;

      if (envPasscode && user.role === 'admin' && user.institutional_id === 'ADM-001') {
        const a = Buffer.from(password);
        const b = Buffer.from(envPasscode);
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          valid = true;
        }
      }

      if (!valid) {
        valid = verifyPassword(password, user.password_hash);
      }

      if (!valid) {
        return res.status(401).json({ error: GENERIC_LOGIN_ERROR });
      }

      const session = await createSessionForUser(user.id);
      res.json({
        token: session.token,
        expiresAt: session.expiresAt,
        user: {
          id: user.id,
          role: user.role,
          institutional_id: user.institutional_id,
          email: user.email,
          full_name: user.full_name,
          department: user.department,
          batch_year: user.batch_year,
          avatar_id: user.avatar_id,
          is_active: user.is_active,
        },
      });
    }),
  );

  // Google Sign-In via Firebase ID Token verification
  router.post(
    '/auth/google',
    asyncHandler(async (req, res) => {
      const authHeader = req.headers.authorization || '';
      const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const idToken = bearerToken || (typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '');
      const rawRole = safeStr(req.body?.role, 20);
      const expectedRole = ['student', 'mentor', 'admin'].includes(rawRole)
        ? (rawRole as 'student' | 'mentor' | 'admin')
        : undefined;

      if (!idToken) {
        return res.status(401).json({ error: 'Missing Google sign-in token.' });
      }

      let decoded;
      try {
        decoded = await adminAuth.verifyIdToken(idToken);
      } catch (err) {
        console.error('Firebase ID token verification failed:', err);
        return res.status(401).json({ error: 'Google authentication could not be verified. Please try again.' });
      }

      if (!decoded.email) {
        return res.status(400).json({ error: 'Your Google account did not return an email address.' });
      }

      const synced = await linkOrSyncFirebaseUser({
        uid: decoded.uid,
        email: decoded.email,
        displayName: decoded.name,
        expectedRole,
      });

      if (!synced.ok || !synced.user) {
        return res.status(synced.status || 403).json({ error: synced.error || 'Authentication failed.' });
      }

      const user = synced.user;
      res.json({
        token: idToken,
        user: {
          id: user.id,
          role: user.role,
          institutional_id: user.institutional_id,
          email: user.email,
          full_name: user.full_name,
          department: user.department,
          batch_year: user.batch_year,
          avatar_id: user.avatar_id,
          is_active: user.is_active,
        },
      });
    }),
  );

  router.post(
    '/auth/logout',
    requireAuth,
    asyncHandler(async (req, res) => {
      if (req.sessionTokenHash) {
        await runDbQuery('auth.logout', () =>
          db
            .update(sessions)
            .set({ revoked: 1 })
            .where(eq(sessions.token_hash, req.sessionTokenHash!)),
        );
      }
      res.json({ success: true });
    }),
  );

  router.get(
    '/auth/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const [settings] = await runDbQuery('auth.me', () =>
        db
          .select({
            college_name: collegeSettings.college_name,
            college_logo_url: collegeSettings.college_logo_url,
            academic_year: collegeSettings.academic_year,
            date_format: collegeSettings.date_format,
            time_format: collegeSettings.time_format,
            timezone: collegeSettings.timezone,
            retention_days: collegeSettings.retention_days,
          })
          .from(collegeSettings)
          .where(eq(collegeSettings.id, 1))
          .limit(1),
      );
      res.json({ user: req.user, settings: settings ?? null });
    }),
  );

  router.post(
    '/auth/change-password',
    requireAuth,
    asyncHandler(async (req, res) => {
      const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (!currentPassword || newPassword.length < 8) {
        return res.status(400).json({
          error: 'Provide your current password and a new password of at least 8 characters.',
        });
      }

      const [row] = await runDbQuery('auth.changePwFind', () =>
        db
          .select({
            id: users.id,
            password_hash: users.password_hash,
            institutional_id: users.institutional_id,
            role: users.role,
          })
          .from(users)
          .where(eq(users.id, req.user!.id))
          .limit(1),
      );
      if (!row) {
        return res.status(404).json({ error: 'Account not found.' });
      }

      const envPasscode = (process.env.ADMIN_INITIAL_PASSCODE || '').trim();
      let currentValid = verifyPassword(currentPassword, row.password_hash);
      if (!currentValid && envPasscode && row.role === 'admin' && row.institutional_id === 'ADM-001') {
        const a = Buffer.from(currentPassword);
        const b = Buffer.from(envPasscode);
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          currentValid = true;
        }
      }

      if (!currentValid) {
        return res.status(400).json({ error: 'Current password is incorrect.' });
      }

      const newHash = hashPassword(newPassword);
      await runDbQuery('auth.changePwUpdate', () =>
        db
          .update(users)
          .set({ password_hash: newHash, updated_at: new Date().toISOString() })
          .where(eq(users.id, req.user!.id)),
      );

      await invalidateUserSessions(req.user!.id);
      const freshSession = await createSessionForUser(req.user!.id);

      await writeAuditLog({
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        actorRole: req.user!.role,
        entityType: 'user',
        entityId: req.user!.id,
        action: 'PASSWORD_CHANGED',
        details: 'User changed own password; previous sessions invalidated.',
      });

      res.json({ success: true, token: freshSession.token, expiresAt: freshSession.expiresAt });
    }),
  );

  // =========================================================================
  // 2. NOTIFICATIONS
  // =========================================================================

  router.get(
    '/notifications',
    requireAuth,
    asyncHandler(async (req, res) => {
      const [items, unreadRows] = await runDbQuery('notifications.list', () =>
        Promise.all([
          db
            .select({
              id: notifications.id,
              title: notifications.title,
              body: notifications.body,
              category: notifications.category,
              is_read: notifications.is_read,
              created_at: notifications.created_at,
            })
            .from(notifications)
            .where(
              and(eq(notifications.recipient_id, req.user!.id), eq(notifications.is_dismissed, 0)),
            )
            .orderBy(desc(notifications.created_at))
            .limit(50),
          db
            .select({ id: notifications.id })
            .from(notifications)
            .where(
              and(
                eq(notifications.recipient_id, req.user!.id),
                eq(notifications.is_read, 0),
                eq(notifications.is_dismissed, 0),
              ),
            ),
        ]),
      );
      res.json({ notifications: items, unreadCount: unreadRows.length });
    }),
  );

  router.post(
    '/notifications/:id/read',
    requireAuth,
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      await runDbQuery('notifications.read', () =>
        db
          .update(notifications)
          .set({ is_read: 1 })
          .where(and(eq(notifications.id, id), eq(notifications.recipient_id, req.user!.id))),
      );
      res.json({ success: true });
    }),
  );

  router.post(
    '/notifications/read-all',
    requireAuth,
    asyncHandler(async (req, res) => {
      await runDbQuery('notifications.readAll', () =>
        db
          .update(notifications)
          .set({ is_read: 1 })
          .where(
            and(eq(notifications.recipient_id, req.user!.id), eq(notifications.is_dismissed, 0)),
          ),
      );
      res.json({ success: true });
    }),
  );

  router.post(
    '/notifications/:id/dismiss',
    requireAuth,
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      await runDbQuery('notifications.dismiss', () =>
        db
          .update(notifications)
          .set({ is_dismissed: 1, is_read: 1 })
          .where(and(eq(notifications.id, id), eq(notifications.recipient_id, req.user!.id))),
      );
      res.json({ success: true });
    }),
  );

  router.post(
    '/notifications/clear-all',
    requireAuth,
    asyncHandler(async (req, res) => {
      await runDbQuery('notifications.clearAll', () =>
        db
          .update(notifications)
          .set({ is_dismissed: 1, is_read: 1 })
          .where(eq(notifications.recipient_id, req.user!.id)),
      );
      res.json({ success: true });
    }),
  );

  // =========================================================================
  // 3. PUBLIC LEADERBOARD (Unauthenticated, live, view-only, zero PII)
  // =========================================================================

  router.get(
    '/public/leaderboard/:token',
    asyncHandler(async (req, res) => {
      const token = safeStr(req.params.token, 128);
      if (!token) {
        return res
          .status(404)
          .json({ error: 'This public leaderboard link is invalid or has been revoked.' });
      }

      const [link] = await runDbQuery('public.leaderboardLink', () =>
        db
          .select({
            id: publicLeaderboardLinks.id,
            scope_type: publicLeaderboardLinks.scope_type,
            club_id: publicLeaderboardLinks.club_id,
            token: publicLeaderboardLinks.token,
            club_name: clubs.name,
            club_category: clubs.category,
            club_deleted: clubs.is_deleted,
          })
          .from(publicLeaderboardLinks)
          .leftJoin(clubs, eq(clubs.id, publicLeaderboardLinks.club_id))
          .where(
            and(eq(publicLeaderboardLinks.token, token), eq(publicLeaderboardLinks.is_active, 1)),
          )
          .limit(1),
      );

      if (!link) {
        return res
          .status(404)
          .json({ error: 'This public leaderboard link is invalid or has been revoked.' });
      }

      const [[settings], entries] = await Promise.all([
        runDbQuery('public.leaderboardSettings', () =>
          db
            .select({
              college_name: collegeSettings.college_name,
              college_logo_url: collegeSettings.college_logo_url,
              academic_year: collegeSettings.academic_year,
            })
            .from(collegeSettings)
            .where(eq(collegeSettings.id, 1))
            .limit(1),
        ),
        computeLeaderboard(link.scope_type === 'club' && link.club_id ? link.club_id : undefined),
      ]);

      const sanitizedRows = entries.map((e) => ({
        rank: e.rank,
        studentName: e.studentName,
        avatarId: e.avatarId,
        score: e.score,
      }));

      res.json({
        scopeType: link.scope_type,
        title:
          link.scope_type === 'overall'
            ? 'Overall College Leaderboard'
            : `${link.club_name} Leaderboard`,
        clubCategory: link.club_category || null,
        collegeName: settings?.college_name || 'PW Institute of Innovation',
        collegeLogoUrl: settings?.college_logo_url || '',
        academicYear: settings?.academic_year || '2026-2027',
        updatedAt: new Date().toISOString(),
        rows: sanitizedRows,
      });
    }),
  );

  // =========================================================================
  // 4. STUDENT PORTAL ROUTES
  // =========================================================================

  router.get(
    '/student/dashboard',
    requireAuth,
    requireRole('student'),
    asyncHandler(async (req, res) => {
      const studentId = req.user!.id;
      const [myAchievements, overallBoard, latestActivities, notifRows] = await Promise.all([
        runDbQuery('student.dashboard.achievements', () =>
          db
            .select({ status: achievements.status, score: achievements.score })
            .from(achievements)
            .where(eq(achievements.student_id, studentId)),
        ),
        computeLeaderboard(),
        runDbQuery('student.dashboard.activities', () =>
          db
            .select({
              id: activityLogs.id,
              actor_name: activityLogs.actor_name,
              action_type: activityLogs.action_type,
              summary: activityLogs.summary,
              created_at: activityLogs.created_at,
            })
            .from(activityLogs)
            .where(or(eq(activityLogs.user_id, studentId), eq(activityLogs.actor_id, studentId)))
            .orderBy(desc(activityLogs.created_at))
            .limit(5),
        ),
        runDbQuery('student.dashboard.notifications', () =>
          db
            .select({
              id: notifications.id,
              title: notifications.title,
              body: notifications.body,
              category: notifications.category,
              is_read: notifications.is_read,
              created_at: notifications.created_at,
            })
            .from(notifications)
            .where(
              and(eq(notifications.recipient_id, studentId), eq(notifications.is_dismissed, 0)),
            )
            .orderBy(desc(notifications.created_at))
            .limit(10),
        ),
      ]);

      let totalPoints = 0;
      let approvedAchievements = 0;
      let pendingRequests = 0;
      for (const a of myAchievements) {
        if (a.status === 'Approved') {
          approvedAchievements++;
          totalPoints += Number(a.score || 0);
        } else if (a.status === 'Pending') {
          pendingRequests++;
        }
      }

      const myEntry = overallBoard.find((r) => r.studentId === studentId);

      res.json({
        summary: {
          totalPoints,
          overallRank: myEntry?.rank ?? overallBoard.length + 1,
          totalRankedStudents: overallBoard.length,
          approvedAchievements,
          pendingRequests,
        },
        latestActivities,
        notifications: notifRows,
      });
    }),
  );

  router.get(
    '/student/activities',
    requireAuth,
    requireRole('student'),
    asyncHandler(async (req, res) => {
      const studentId = req.user!.id;
      const activities = await runDbQuery('student.activities', () =>
        db
          .select({
            id: activityLogs.id,
            actor_name: activityLogs.actor_name,
            action_type: activityLogs.action_type,
            summary: activityLogs.summary,
            created_at: activityLogs.created_at,
          })
          .from(activityLogs)
          .where(or(eq(activityLogs.user_id, studentId), eq(activityLogs.actor_id, studentId)))
          .orderBy(desc(activityLogs.created_at))
          .limit(200),
      );
      res.json({ activities });
    }),
  );

  router.get(
    '/student/clubs',
    requireAuth,
    requireRole('student'),
    asyncHandler(async (req, res) => {
      const [activeClubs, myClubs] = await runDbQuery('student.clubs', () =>
        Promise.all([
          db
            .select({
              id: clubs.id,
              name: clubs.name,
              description: clubs.description,
              category: clubs.category,
            })
            .from(clubs)
            .where(eq(clubs.is_deleted, 0))
            .orderBy(asc(clubs.name)),
          db
            .select({
              id: clubs.id,
              name: clubs.name,
              description: clubs.description,
              category: clubs.category,
              joined_at: clubMembers.joined_at,
            })
            .from(clubMembers)
            .innerJoin(clubs, eq(clubs.id, clubMembers.club_id))
            .where(
              and(
                eq(clubMembers.student_id, req.user!.id),
                eq(clubMembers.is_active, 1),
                eq(clubs.is_deleted, 0),
              ),
            )
            .orderBy(asc(clubs.name)),
        ]),
      );
      res.json({ clubs: activeClubs, myClubs });
    }),
  );

  router.get(
    '/student/achievements',
    requireAuth,
    requireRole('student'),
    asyncHandler(async (req, res) => {
      const status = safeStr(req.query.status, 20);
      const conditions = [eq(achievements.student_id, req.user!.id)];
      if (status && ['Pending', 'Approved', 'Rejected', 'Cancelled'].includes(status)) {
        conditions.push(eq(achievements.status, status));
      }

      const rows = await runDbQuery('student.achievements.list', () =>
        db
          .select({
            id: achievements.id,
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
            reviewed_by_name_snapshot: achievements.reviewed_by_name_snapshot,
            reviewed_at: achievements.reviewed_at,
            cancelled_at: achievements.cancelled_at,
          })
          .from(achievements)
          .where(and(...conditions))
          .orderBy(desc(achievements.submission_date), desc(achievements.id)),
      );
      res.json({ achievements: rows });
    }),
  );

  router.post(
    '/student/achievements',
    requireAuth,
    requireRole('student'),
    asyncHandler(async (req, res) => {
      const title = safeStr(req.body?.title, 180);
      const description = safeStr(req.body?.description, 1500);
      const category = safeStr(req.body?.category, 20);
      const clubId = Number(req.body?.clubId);
      const achievementDate = safeStr(req.body?.achievementDate, 20);

      if (
        !title ||
        !description ||
        !['On-campus', 'Off-campus'].includes(category) ||
        !Number.isInteger(clubId) ||
        !isValidDateStr(achievementDate)
      ) {
        return res.status(400).json({
          error:
            'All fields are mandatory: Title, Description, Category, Related Club, and Achievement Date.',
        });
      }

      const [club] = await runDbQuery('student.achievements.findClub', () =>
        db
          .select({ id: clubs.id, name: clubs.name })
          .from(clubs)
          .where(and(eq(clubs.id, clubId), eq(clubs.is_deleted, 0)))
          .limit(1),
      );
      if (!club) {
        return res.status(400).json({ error: 'Selected club is invalid or no longer active.' });
      }

      const dedupeKey = normalizeDedupeKey(req.user!.id, clubId, title, achievementDate);
      const [duplicate] = await runDbQuery('student.achievements.dedupe', () =>
        db
          .select({ id: achievements.id, status: achievements.status })
          .from(achievements)
          .where(
            and(
              eq(achievements.dedupe_key, dedupeKey),
              inArray(achievements.status, ['Pending', 'Approved']),
            ),
          )
          .limit(1),
      );
      if (duplicate) {
        return res.status(409).json({
          error: `A duplicate achievement with the same title, club, and date already exists (${duplicate.status}).`,
        });
      }

      const now = new Date().toISOString();
      const [inserted] = await runDbQuery('student.achievements.insert', () =>
        db
          .insert(achievements)
          .values({
            student_id: req.user!.id,
            club_id: club.id,
            club_name_snapshot: club.name,
            title,
            description,
            category,
            achievement_date: achievementDate,
            submission_date: now,
            status: 'Pending',
            dedupe_key: dedupeKey,
            created_at: now,
            updated_at: now,
          })
          .returning({ id: achievements.id }),
      );

      await Promise.all([
        writeActivityLog({
          userId: req.user!.id,
          actorId: req.user!.id,
          actorName: req.user!.full_name,
          scope: 'student',
          actionType: 'ACHIEVEMENT_SUBMITTED',
          summary: `Submitted "${title}" under ${club.name}`,
          clubId: club.id,
        }),
        notifyClubMentors(
          club.id,
          'New Achievement Submission',
          `${req.user!.full_name} submitted "${title}" (${category}) under ${club.name}.`,
        ),
        notifyAllAdmins(
          'New Achievement Submission',
          `${req.user!.full_name} submitted "${title}" under ${club.name}.`,
          'achievement',
        ),
        createNotification({
          recipientId: req.user!.id,
          title: 'Achievement Submitted',
          body: `Your request "${title}" has been submitted for mentor review under ${club.name}.`,
          category: 'achievement',
        }),
      ]);

      res.status(201).json({ id: inserted.id, status: 'Pending' });
    }),
  );

  router.post(
    '/student/achievements/:id/cancel',
    requireAuth,
    requireRole('student'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const [existing] = await runDbQuery('student.achievements.cancelFind', () =>
        db
          .select({
            id: achievements.id,
            title: achievements.title,
            club_id: achievements.club_id,
            status: achievements.status,
          })
          .from(achievements)
          .where(and(eq(achievements.id, id), eq(achievements.student_id, req.user!.id)))
          .limit(1),
      );

      if (!existing) {
        return res.status(404).json({ error: 'Achievement request not found.' });
      }
      if (existing.status !== 'Pending') {
        return res
          .status(400)
          .json({ error: 'Only Pending achievement requests can be cancelled.' });
      }

      const now = new Date().toISOString();
      const updated = await runDbQuery('student.achievements.cancelUpdate', () =>
        db
          .update(achievements)
          .set({ status: 'Cancelled', cancelled_at: now, updated_at: now })
          .where(
            and(
              eq(achievements.id, id),
              eq(achievements.student_id, req.user!.id),
              eq(achievements.status, 'Pending'),
            ),
          )
          .returning({ id: achievements.id }),
      );

      if (updated.length === 0) {
        return res.status(409).json({
          error: 'This request has already been processed and can no longer be cancelled.',
        });
      }

      await writeActivityLog({
        userId: req.user!.id,
        actorId: req.user!.id,
        actorName: req.user!.full_name,
        scope: 'student',
        actionType: 'ACHIEVEMENT_CANCELLED',
        summary: `Cancelled pending request "${existing.title}"`,
        clubId: existing.club_id,
      });

      res.json({ success: true });
    }),
  );

  router.get(
    '/student/leaderboard',
    requireAuth,
    requireRole('student'),
    asyncHandler(async (req, res) => {
      const type = req.query.type === 'club' ? 'club' : 'overall';
      const clubId = type === 'club' ? Number(req.query.clubId) : undefined;
      if (type === 'club' && (!Number.isInteger(clubId) || !clubId)) {
        return res.status(400).json({ error: 'Valid clubId is required for club-wise leaderboard.' });
      }

      const fullBoard = await computeLeaderboard(clubId);
      const top10 = fullBoard.slice(0, 10).map((r) => ({
        rank: r.rank,
        studentName: r.studentName,
        avatarId: r.avatarId,
        score: r.score,
        isCurrentUser: r.studentId === req.user!.id,
      }));
      const myEntry = fullBoard.find((r) => r.studentId === req.user!.id);
      const inTop10 = top10.some((r) => r.isCurrentUser);

      res.json({
        top10,
        totalRanked: fullBoard.length,
        outsideTop10Self:
          !inTop10 && myEntry
            ? {
                rank: myEntry.rank,
                studentName: myEntry.studentName,
                avatarId: myEntry.avatarId,
                score: myEntry.score,
              }
            : null,
      });
    }),
  );

  router.get(
    '/student/profile',
    requireAuth,
    requireRole('student'),
    asyncHandler(async (req, res) => {
      const studentId = req.user!.id;
      const [history, overallBoard, myClubs] = await Promise.all([
        runDbQuery('student.profile.history', () =>
          db
            .select({
              id: achievements.id,
              club_name_snapshot: achievements.club_name_snapshot,
              title: achievements.title,
              description: achievements.description,
              category: achievements.category,
              achievement_date: achievements.achievement_date,
              submission_date: achievements.submission_date,
              status: achievements.status,
              score: achievements.score,
              rejection_reason: achievements.rejection_reason,
              reviewed_by_name_snapshot: achievements.reviewed_by_name_snapshot,
              reviewed_at: achievements.reviewed_at,
            })
            .from(achievements)
            .where(eq(achievements.student_id, studentId))
            .orderBy(desc(achievements.submission_date), desc(achievements.id)),
        ),
        computeLeaderboard(),
        runDbQuery('student.profile.clubs', () =>
          db
            .select({
              id: clubs.id,
              name: clubs.name,
              category: clubs.category,
              description: clubs.description,
              joined_at: clubMembers.joined_at,
            })
            .from(clubMembers)
            .innerJoin(clubs, eq(clubs.id, clubMembers.club_id))
            .where(
              and(
                eq(clubMembers.student_id, studentId),
                eq(clubMembers.is_active, 1),
                eq(clubs.is_deleted, 0),
              ),
            )
            .orderBy(asc(clubs.name)),
        ),
      ]);

      let totalPoints = 0;
      let approvedCount = 0;
      let pendingCount = 0;
      let rejectedCount = 0;
      let cancelledCount = 0;
      let onCampusPoints = 0;
      let offCampusPoints = 0;

      for (const a of history) {
        if (a.status === 'Approved') {
          approvedCount++;
          const pts = Number(a.score || 0);
          totalPoints += pts;
          if (a.category === 'On-campus') onCampusPoints += pts;
          if (a.category === 'Off-campus') offCampusPoints += pts;
        } else if (a.status === 'Pending') {
          pendingCount++;
        } else if (a.status === 'Rejected') {
          rejectedCount++;
        } else if (a.status === 'Cancelled') {
          cancelledCount++;
        }
      }

      const myEntry = overallBoard.find((r) => r.studentId === studentId);

      res.json({
        profile: req.user,
        performance: {
          totalPoints,
          overallRank: myEntry?.rank ?? overallBoard.length + 1,
          approvedCount,
          pendingCount,
          rejectedCount,
          cancelledCount,
          onCampusPoints,
          offCampusPoints,
        },
        myClubs,
        history,
      });
    }),
  );

  router.patch(
    '/student/profile/avatar',
    requireAuth,
    requireRole('student'),
    asyncHandler(async (req, res) => {
      const avatarId = safeStr(req.body?.avatarId, 30);
      if (!ALLOWED_AVATARS.has(avatarId)) {
        return res.status(400).json({ error: 'Selected avatar is not valid.' });
      }
      await runDbQuery('student.profile.avatar', () =>
        db
          .update(users)
          .set({ avatar_id: avatarId, updated_at: new Date().toISOString() })
          .where(eq(users.id, req.user!.id)),
      );
      res.json({ success: true, avatarId });
    }),
  );

  // =========================================================================
  // 5. CLUB MENTOR PORTAL ROUTES
  // =========================================================================

  async function getMentorAssignedClubIds(mentorId: number): Promise<number[]> {
    const rows = await runDbQuery('mentor.assignedClubIds', () =>
      db
        .select({ club_id: clubMentors.club_id })
        .from(clubMentors)
        .innerJoin(clubs, eq(clubs.id, clubMentors.club_id))
        .where(
          and(
            eq(clubMentors.mentor_id, mentorId),
            eq(clubMentors.is_active, 1),
            eq(clubs.is_deleted, 0),
          ),
        ),
    );
    return rows.map((r) => r.club_id);
  }

  router.get(
    '/mentor/dashboard',
    requireAuth,
    requireRole('mentor'),
    asyncHandler(async (req, res) => {
      const mentorId = req.user!.id;
      const [assignedClubRows, latestDecisions] = await runDbQuery('mentor.dashboard', () =>
        Promise.all([
          db
            .select({
              id: clubs.id,
              name: clubs.name,
              category: clubs.category,
            })
            .from(clubMentors)
            .innerJoin(clubs, eq(clubs.id, clubMentors.club_id))
            .where(
              and(
                eq(clubMentors.mentor_id, mentorId),
                eq(clubMentors.is_active, 1),
                eq(clubs.is_deleted, 0),
              ),
            )
            .orderBy(asc(clubs.name)),
          db
            .select({
              id: achievements.id,
              title: achievements.title,
              club_name_snapshot: achievements.club_name_snapshot,
              category: achievements.category,
              status: achievements.status,
              score: achievements.score,
              rejection_reason: achievements.rejection_reason,
              reviewed_at: achievements.reviewed_at,
              student_name: users.full_name,
              student_pw_id: users.institutional_id,
            })
            .from(achievements)
            .innerJoin(users, eq(users.id, achievements.student_id))
            .where(
              and(
                eq(achievements.reviewed_by_mentor_id, mentorId),
                inArray(achievements.status, ['Approved', 'Rejected']),
              ),
            )
            .orderBy(desc(achievements.reviewed_at))
            .limit(3),
        ]),
      );

      const clubIds = assignedClubRows.map((c) => c.id);
      const [pendingRows, memberRows] =
        clubIds.length > 0
          ? await runDbQuery('mentor.dashboard.counts', () =>
              Promise.all([
                db
                  .select({ club_id: achievements.club_id })
                  .from(achievements)
                  .where(
                    and(inArray(achievements.club_id, clubIds), eq(achievements.status, 'Pending')),
                  ),
                db
                  .select({ club_id: clubMembers.club_id })
                  .from(clubMembers)
                  .where(
                    and(inArray(clubMembers.club_id, clubIds), eq(clubMembers.is_active, 1)),
                  ),
              ]),
            )
          : [[], []];

      const pendingCountMap = new Map<number, number>();
      for (const p of pendingRows) {
        pendingCountMap.set(p.club_id, (pendingCountMap.get(p.club_id) || 0) + 1);
      }
      const memberCountMap = new Map<number, number>();
      for (const m of memberRows) {
        memberCountMap.set(m.club_id, (memberCountMap.get(m.club_id) || 0) + 1);
      }

      const assignedClubs = assignedClubRows.map((c) => ({
        ...c,
        pendingCount: pendingCountMap.get(c.id) || 0,
        memberCount: memberCountMap.get(c.id) || 0,
      }));
      const totalPending = assignedClubs.reduce((acc, c) => acc + c.pendingCount, 0);

      res.json({
        totalPending,
        assignedClubs,
        latestDecisions,
      });
    }),
  );

  router.get(
    '/mentor/achievements',
    requireAuth,
    requireRole('mentor'),
    asyncHandler(async (req, res) => {
      const assignedClubIds = await getMentorAssignedClubIds(req.user!.id);
      if (assignedClubIds.length === 0) {
        return res.json({ achievements: [], total: 0, assignedClubs: [] });
      }

      const status = safeStr(req.query.status, 20);
      const category = safeStr(req.query.category, 20);
      const clubId = req.query.clubId ? Number(req.query.clubId) : null;
      const submissionDate = safeStr(req.query.submissionDate, 20);
      const search = safeStr(req.query.search, 120).toLowerCase();
      const sortAsc = req.query.sort === 'oldest';
      const limit = Math.min(Math.max(Number(req.query.limit || 5), 1), 200);
      const offset = Math.max(Number(req.query.offset || 0), 0);

      const targetClubIds =
        clubId && assignedClubIds.includes(clubId) ? [clubId] : assignedClubIds;

      const conditions: any[] = [inArray(achievements.club_id, targetClubIds)];
      if (status && ['Pending', 'Approved', 'Rejected', 'Cancelled'].includes(status)) {
        conditions.push(eq(achievements.status, status));
      }
      if (category && ['On-campus', 'Off-campus'].includes(category)) {
        conditions.push(eq(achievements.category, category));
      }
      if (submissionDate && isValidDateStr(submissionDate)) {
        conditions.push(like(achievements.submission_date, `${submissionDate}%`));
      }
      if (search) {
        const pattern = `%${search}%`;
        conditions.push(
          or(
            ilike(users.full_name, pattern),
            ilike(users.institutional_id, pattern),
            ilike(achievements.title, pattern),
          ),
        );
      }

      const whereClause = and(...conditions);

      const [countRows, rows] = await runDbQuery('mentor.achievements.list', () =>
        Promise.all([
          db
            .select({ id: achievements.id })
            .from(achievements)
            .innerJoin(users, eq(users.id, achievements.student_id))
            .where(whereClause),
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
              reviewed_by_name_snapshot: achievements.reviewed_by_name_snapshot,
              reviewed_at: achievements.reviewed_at,
              student_name: users.full_name,
              student_pw_id: users.institutional_id,
              student_department: users.department,
            })
            .from(achievements)
            .innerJoin(users, eq(users.id, achievements.student_id))
            .where(whereClause)
            .orderBy(
              sortAsc ? asc(achievements.submission_date) : desc(achievements.submission_date),
              sortAsc ? asc(achievements.id) : desc(achievements.id),
            )
            .limit(limit)
            .offset(offset),
        ]),
      );

      res.json({ achievements: rows, total: countRows.length });
    }),
  );

  router.post(
    '/mentor/achievements/:id/decision',
    requireAuth,
    requireRole('mentor'),
    asyncHandler(async (req, res) => {
      const achievementId = Number(req.params.id);
      const decision = safeStr(req.body?.decision, 20);
      const rejectionReason = safeStr(req.body?.rejectionReason, 600);
      const rawScore = req.body?.score;

      if (!['Approved', 'Rejected'].includes(decision)) {
        return res.status(400).json({ error: 'Decision must be Approved or Rejected.' });
      }

      const [assignedClubIds, achRows] = await Promise.all([
        getMentorAssignedClubIds(req.user!.id),
        runDbQuery('mentor.decision.findAch', () =>
          db
            .select({
              id: achievements.id,
              student_id: achievements.student_id,
              club_id: achievements.club_id,
              title: achievements.title,
              category: achievements.category,
              status: achievements.status,
              student_name: users.full_name,
            })
            .from(achievements)
            .innerJoin(users, eq(users.id, achievements.student_id))
            .where(eq(achievements.id, achievementId))
            .limit(1),
        ),
      ]);

      const ach = achRows[0];
      if (!ach) {
        return res.status(404).json({ error: 'Achievement request not found.' });
      }
      if (!assignedClubIds.includes(ach.club_id)) {
        return res
          .status(403)
          .json({ error: 'You are not assigned to review achievements for this club.' });
      }

      let finalScore: number | null = null;
      if (decision === 'Approved') {
        const parsed = Number(rawScore);
        const maxScore = ach.category === 'On-campus' ? 20 : 50;
        if (
          rawScore === '' ||
          rawScore === null ||
          rawScore === undefined ||
          !Number.isInteger(parsed) ||
          parsed < 0 ||
          parsed > maxScore
        ) {
          return res.status(400).json({
            error: `Score must be a whole number between 0 and ${maxScore} for ${ach.category} achievements.`,
          });
        }
        finalScore = parsed;
      }

      const now = new Date().toISOString();
      const updated = await runDbQuery('mentor.decision.update', () =>
        db
          .update(achievements)
          .set({
            status: decision,
            score: finalScore,
            rejection_reason: decision === 'Rejected' ? rejectionReason || null : null,
            reviewed_by_mentor_id: req.user!.id,
            reviewed_by_name_snapshot: req.user!.full_name,
            reviewed_at: now,
            updated_at: now,
          })
          .where(and(eq(achievements.id, achievementId), eq(achievements.status, 'Pending')))
          .returning({ id: achievements.id }),
      );

      if (updated.length === 0) {
        return res.status(409).json({
          error:
            'This achievement has already been decided by another mentor or cancelled by the student.',
        });
      }

      await Promise.all([
        writeActivityLog({
          userId: ach.student_id,
          actorId: req.user!.id,
          actorName: req.user!.full_name,
          scope: 'mentor',
          actionType: decision === 'Approved' ? 'ACHIEVEMENT_APPROVED' : 'ACHIEVEMENT_REJECTED',
          summary:
            decision === 'Approved'
              ? `Approved "${ach.title}" for ${ach.student_name} (+${finalScore} pts)`
              : `Rejected "${ach.title}" for ${ach.student_name}`,
          clubId: ach.club_id,
        }),
        createNotification({
          recipientId: ach.student_id,
          title: decision === 'Approved' ? 'Achievement Approved' : 'Achievement Rejected',
          body:
            decision === 'Approved'
              ? `Your achievement "${ach.title}" was approved by ${req.user!.full_name} with a score of ${finalScore} points.`
              : `Your achievement "${ach.title}" was rejected by ${req.user!.full_name}.${rejectionReason ? ` Reason: ${rejectionReason}` : ''}`,
          category: 'achievement',
        }),
      ]);

      res.json({ success: true, status: decision, score: finalScore });
    }),
  );

  router.get(
    '/mentor/clubs/:clubId/members',
    requireAuth,
    requireRole('mentor'),
    asyncHandler(async (req, res) => {
      const clubId = Number(req.params.clubId);
      const assignedClubIds = await getMentorAssignedClubIds(req.user!.id);
      if (!assignedClubIds.includes(clubId)) {
        return res.status(403).json({ error: 'You are not assigned to this club.' });
      }

      const [memberRows, clubApproved, allActiveStudents] = await runDbQuery(
        'mentor.clubMembers',
        () =>
          Promise.all([
            db
              .select({
                id: users.id,
                institutional_id: users.institutional_id,
                full_name: users.full_name,
                email: users.email,
                department: users.department,
                batch_year: users.batch_year,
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
            db
              .select({
                id: users.id,
                institutional_id: users.institutional_id,
                full_name: users.full_name,
                department: users.department,
                batch_year: users.batch_year,
              })
              .from(users)
              .where(
                and(eq(users.role, 'student'), eq(users.is_active, 1), eq(users.is_deleted, 0)),
              )
              .orderBy(asc(users.full_name)),
          ]),
      );

      const ptsMap = new Map<number, number>();
      for (const a of clubApproved) {
        ptsMap.set(a.student_id, (ptsMap.get(a.student_id) || 0) + Number(a.score || 0));
      }

      const activeMemberIds = new Set(memberRows.map((m) => m.id));
      const members = memberRows.map((m) => ({
        ...m,
        clubPoints: ptsMap.get(m.id) || 0,
      }));
      const availableStudents = allActiveStudents.filter((s) => !activeMemberIds.has(s.id));

      res.json({ members, availableStudents });
    }),
  );

  async function processBulkClubMembership(params: {
    clubId: number;
    clubName: string;
    action: 'add' | 'remove';
    identifiers: string[];
    actor: { id: number; full_name: string; role: string };
  }) {
    const succeeded: Array<{ identifier: string; studentName: string; pwId: string }> = [];
    const failed: Array<{ identifier: string; reason: string }> = [];
    const now = new Date().toISOString();

    for (const raw of params.identifiers) {
      const identifier = safeStr(raw, 120);
      if (!identifier) continue;

      const [student] = await runDbQuery('bulkMembership.findStudent', () =>
        db
          .select({
            id: users.id,
            institutional_id: users.institutional_id,
            full_name: users.full_name,
            is_active: users.is_active,
          })
          .from(users)
          .where(
            and(
              eq(users.role, 'student'),
              eq(users.is_deleted, 0),
              or(
                sql`lower(${users.institutional_id}) = lower(${identifier})`,
                sql`lower(${users.email}) = lower(${identifier})`,
              ),
            ),
          )
          .limit(1),
      );

      if (!student) {
        failed.push({
          identifier,
          reason: 'No existing student account found for this PW ID or email.',
        });
        continue;
      }

      const [existing] = await runDbQuery('bulkMembership.findExisting', () =>
        db
          .select({ id: clubMembers.id })
          .from(clubMembers)
          .where(
            and(
              eq(clubMembers.club_id, params.clubId),
              eq(clubMembers.student_id, student.id),
              eq(clubMembers.is_active, 1),
            ),
          )
          .limit(1),
      );

      if (params.action === 'add') {
        if (student.is_active !== 1) {
          failed.push({ identifier, reason: 'Student account is currently deactivated.' });
          continue;
        }
        if (existing) {
          failed.push({ identifier, reason: 'Student is already an active member of this club.' });
          continue;
        }
        await runDbQuery('bulkMembership.insert', () =>
          db.insert(clubMembers).values({
            club_id: params.clubId,
            student_id: student.id,
            joined_at: now,
            is_active: 1,
          }),
        );
        await createNotification({
          recipientId: student.id,
          title: 'Added to Club',
          body: `You have been added as a member of ${params.clubName}.`,
          category: 'club',
        });
        succeeded.push({
          identifier,
          studentName: student.full_name,
          pwId: student.institutional_id,
        });
      } else {
        if (!existing) {
          failed.push({
            identifier,
            reason: 'Student is not currently an active member of this club.',
          });
          continue;
        }
        await runDbQuery('bulkMembership.remove', () =>
          db
            .update(clubMembers)
            .set({ is_active: 0, removed_at: now })
            .where(eq(clubMembers.id, existing.id)),
        );
        await createNotification({
          recipientId: student.id,
          title: 'Removed from Club',
          body: `Your active membership in ${params.clubName} has ended. Your historical points and achievements remain preserved.`,
          category: 'club',
        });
        succeeded.push({
          identifier,
          studentName: student.full_name,
          pwId: student.institutional_id,
        });
      }
    }

    if (succeeded.length > 0) {
      await writeActivityLog({
        actorId: params.actor.id,
        actorName: params.actor.full_name,
        scope: params.actor.role,
        actionType: params.action === 'add' ? 'CLUB_MEMBERS_ADDED' : 'CLUB_MEMBERS_REMOVED',
        summary: `${params.action === 'add' ? 'Added' : 'Removed'} ${succeeded.length} member(s) ${params.action === 'add' ? 'to' : 'from'} ${params.clubName}`,
        clubId: params.clubId,
      });
    }

    return { succeeded, failed };
  }

  router.post(
    '/mentor/clubs/:clubId/members/bulk',
    requireAuth,
    requireRole('mentor'),
    asyncHandler(async (req, res) => {
      const clubId = Number(req.params.clubId);
      const assignedClubIds = await getMentorAssignedClubIds(req.user!.id);
      if (!assignedClubIds.includes(clubId)) {
        return res.status(403).json({ error: 'You are not assigned to this club.' });
      }
      const action = req.body?.action === 'remove' ? 'remove' : 'add';
      const identifiers = Array.isArray(req.body?.identifiers) ? req.body.identifiers : [];
      if (identifiers.length === 0) {
        return res.status(400).json({ error: 'Provide at least one student PW ID or college email.' });
      }
      const [club] = await runDbQuery('mentor.bulkFindClub', () =>
        db
          .select({ id: clubs.id, name: clubs.name })
          .from(clubs)
          .where(and(eq(clubs.id, clubId), eq(clubs.is_deleted, 0)))
          .limit(1),
      );
      if (!club) return res.status(404).json({ error: 'Club not found.' });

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

  router.get(
    '/mentor/leaderboard',
    requireAuth,
    requireRole('mentor'),
    asyncHandler(async (req, res) => {
      const type = req.query.type === 'club' ? 'club' : 'overall';
      const clubId = type === 'club' ? Number(req.query.clubId) : undefined;
      const assignedClubIds = await getMentorAssignedClubIds(req.user!.id);

      if (type === 'club' && (!clubId || !assignedClubIds.includes(clubId))) {
        return res.status(403).json({
          error: 'Mentors can only view club-wise leaderboards for currently assigned clubs.',
        });
      }

      const [fullBoard, activeLinks] = await Promise.all([
        computeLeaderboard(clubId),
        runDbQuery('mentor.leaderboard.link', () =>
          type === 'overall'
            ? db
                .select({
                  token: publicLeaderboardLinks.token,
                  created_at: publicLeaderboardLinks.created_at,
                })
                .from(publicLeaderboardLinks)
                .where(
                  and(
                    eq(publicLeaderboardLinks.scope_type, 'overall'),
                    eq(publicLeaderboardLinks.is_active, 1),
                  ),
                )
                .limit(1)
            : db
                .select({
                  token: publicLeaderboardLinks.token,
                  created_at: publicLeaderboardLinks.created_at,
                })
                .from(publicLeaderboardLinks)
                .where(
                  and(
                    eq(publicLeaderboardLinks.scope_type, 'club'),
                    eq(publicLeaderboardLinks.club_id, clubId!),
                    eq(publicLeaderboardLinks.is_active, 1),
                  ),
                )
                .limit(1),
        ),
      ]);

      res.json({
        rows: fullBoard.map((r) => ({
          rank: r.rank,
          studentName: r.studentName,
          avatarId: r.avatarId,
          score: r.score,
        })),
        publicLinkToken: activeLinks[0]?.token || null,
      });
    }),
  );

  router.get(
    '/mentor/profile',
    requireAuth,
    requireRole('mentor'),
    asyncHandler(async (req, res) => {
      const assignedClubs = await runDbQuery('mentor.profile', () =>
        db
          .select({
            id: clubs.id,
            name: clubs.name,
            category: clubs.category,
            description: clubs.description,
            assigned_at: clubMentors.assigned_at,
          })
          .from(clubMentors)
          .innerJoin(clubs, eq(clubs.id, clubMentors.club_id))
          .where(
            and(
              eq(clubMentors.mentor_id, req.user!.id),
              eq(clubMentors.is_active, 1),
              eq(clubs.is_deleted, 0),
            ),
          )
          .orderBy(asc(clubs.name)),
      );
      res.json({ profile: req.user, assignedClubs });
    }),
  );

  // =========================================================================
  // 6. ADMIN PORTAL ROUTES
  // =========================================================================
  registerAdminRoutes(router, processBulkClubMembership);

  return router;
}
