import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { and, eq } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import {
  achievements,
  activityLogs,
  auditLogs,
  clubMembers,
  clubMentors,
  notifications,
  sessions,
  users,
} from '../src/db/schema.ts';
import { findUserByUid, linkOrSyncFirebaseUser } from '../src/db/users.ts';
import { adminAuth } from '../src/lib/firebase-admin.ts';
import { runDbQuery } from './db.ts';

export interface AuthUser {
  id: number;
  role: 'student' | 'mentor' | 'admin';
  institutional_id: string;
  email: string;
  full_name: string;
  department: string;
  batch_year: string;
  avatar_id: string;
  is_active: number;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
  sessionTokenHash?: string;
  firebaseUid?: string;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createSessionForUser(userId: number): Promise<{ token: string; expiresAt: string }> {
  return runDbQuery('createSessionForUser', async () => {
    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashToken(token);
    const now = new Date();
    const expires = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    await db.insert(sessions).values({
      user_id: userId,
      token_hash: tokenHash,
      expires_at: expires.toISOString(),
      revoked: 0,
      created_at: now.toISOString(),
    });
    return { token, expiresAt: expires.toISOString() };
  });
}

export async function invalidateUserSessions(userId: number): Promise<void> {
  await runDbQuery('invalidateUserSessions', async () => {
    await db.update(sessions).set({ revoked: 1 }).where(eq(sessions.user_id, userId));
  });
}

function toAuthUser(row: {
  id: number;
  role: string;
  institutional_id: string;
  email: string;
  full_name: string;
  department: string;
  batch_year: string;
  avatar_id: string;
  is_active: number;
}): AuthUser {
  return {
    id: row.id,
    role: row.role as 'student' | 'mentor' | 'admin',
    institutional_id: row.institutional_id,
    email: row.email,
    full_name: row.full_name,
    department: row.department,
    batch_year: row.batch_year,
    avatar_id: row.avatar_id,
    is_active: row.is_active,
  };
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  const token = authHeader.slice(7).trim();
  if (!token || token.length < 32) {
    return res.status(401).json({ error: 'Invalid session token.' });
  }

  try {
    // 1. Check if token is a Firebase ID token (JWT format: header.payload.signature)
    if (token.split('.').length === 3) {
      let decoded;
      try {
        decoded = await adminAuth.verifyIdToken(token);
      } catch {
        return res.status(401).json({ error: 'Your Google sign-in session has expired. Please sign in again.' });
      }

      let dbUser = await findUserByUid(decoded.uid);
      if (!dbUser && decoded.email) {
        const synced = await linkOrSyncFirebaseUser({
          uid: decoded.uid,
          email: decoded.email,
          displayName: decoded.name,
        });
        if (!synced.ok || !synced.user) {
          return res.status(synced.status || 403).json({ error: synced.error || 'Authentication failed.' });
        }
        dbUser = synced.user;
      }

      if (!dbUser || dbUser.is_active !== 1 || dbUser.is_deleted === 1) {
        return res.status(401).json({ error: 'Your account is inactive or unavailable. Please contact an Administrator.' });
      }

      req.user = toAuthUser(dbUser);
      req.firebaseUid = decoded.uid;
      return next();
    }

    // 2. Otherwise verify institutional session token stored in PostgreSQL
    const tokenHash = hashToken(token);
    const rows = await runDbQuery('requireAuth.sessionLookup', () =>
      db
        .select({
          session_id: sessions.id,
          expires_at: sessions.expires_at,
          revoked: sessions.revoked,
          id: users.id,
          role: users.role,
          institutional_id: users.institutional_id,
          email: users.email,
          full_name: users.full_name,
          department: users.department,
          batch_year: users.batch_year,
          avatar_id: users.avatar_id,
          is_active: users.is_active,
          is_deleted: users.is_deleted,
        })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.user_id))
        .where(eq(sessions.token_hash, tokenHash))
        .limit(1),
    );

    const row = rows[0];
    if (!row || row.revoked === 1 || row.is_active !== 1 || row.is_deleted === 1) {
      return res.status(401).json({ error: 'Your session has expired or been revoked. Please sign in again.' });
    }

    if (new Date(row.expires_at).getTime() < Date.now()) {
      await runDbQuery('requireAuth.revokeExpired', () =>
        db.update(sessions).set({ revoked: 1 }).where(eq(sessions.id, row.session_id)),
      );
      return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
    }

    req.user = toAuthUser(row);
    req.sessionTokenHash = tokenHash;
    return next();
  } catch (error) {
    console.error('Authentication middleware error:', error);
    return res.status(500).json({ error: 'Unable to verify authentication right now.' });
  }
}

export function requireRole(...roles: Array<'student' | 'mentor' | 'admin'>) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    }
    next();
  };
}

export async function writeAuditLog(params: {
  actorId: number | null;
  actorName: string;
  actorRole: string;
  entityType: string;
  entityId?: number | null;
  action: string;
  fieldChanged?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  details?: string | null;
}) {
  await runDbQuery('writeAuditLog', () =>
    db.insert(auditLogs).values({
      actor_id: params.actorId,
      actor_name: params.actorName,
      actor_role: params.actorRole,
      entity_type: params.entityType,
      entity_id: params.entityId ?? null,
      action: params.action,
      field_changed: params.fieldChanged ?? null,
      old_value: params.oldValue ?? null,
      new_value: params.newValue ?? null,
      details: params.details ?? null,
      created_at: new Date().toISOString(),
    }),
  );
}

export async function writeActivityLog(params: {
  userId?: number | null;
  actorId?: number | null;
  actorName: string;
  scope: string;
  actionType: string;
  summary: string;
  clubId?: number | null;
}) {
  await runDbQuery('writeActivityLog', () =>
    db.insert(activityLogs).values({
      user_id: params.userId ?? null,
      actor_id: params.actorId ?? null,
      actor_name: params.actorName,
      scope: params.scope,
      action_type: params.actionType,
      summary: params.summary,
      club_id: params.clubId ?? null,
      created_at: new Date().toISOString(),
    }),
  );
}

export async function createNotification(params: {
  recipientId: number;
  title: string;
  body: string;
  category: 'achievement' | 'club' | 'account' | 'system' | 'backup';
}) {
  await runDbQuery('createNotification', () =>
    db.insert(notifications).values({
      recipient_id: params.recipientId,
      title: params.title,
      body: params.body,
      category: params.category,
      is_read: 0,
      is_dismissed: 0,
      created_at: new Date().toISOString(),
    }),
  );
}

export async function notifyAllAdmins(
  title: string,
  body: string,
  category: 'achievement' | 'club' | 'account' | 'system' | 'backup',
) {
  const admins = await runDbQuery('notifyAllAdmins.select', () =>
    db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, 'admin'), eq(users.is_active, 1), eq(users.is_deleted, 0))),
  );
  if (admins.length === 0) return;
  const now = new Date().toISOString();
  await runDbQuery('notifyAllAdmins.insert', () =>
    db.insert(notifications).values(
      admins.map((a) => ({
        recipient_id: a.id,
        title,
        body,
        category,
        is_read: 0,
        is_dismissed: 0,
        created_at: now,
      })),
    ),
  );
}

export async function notifyClubMentors(clubId: number, title: string, body: string) {
  const mentors = await runDbQuery('notifyClubMentors.select', () =>
    db
      .select({ mentor_id: clubMentors.mentor_id })
      .from(clubMentors)
      .innerJoin(users, eq(users.id, clubMentors.mentor_id))
      .where(
        and(
          eq(clubMentors.club_id, clubId),
          eq(clubMentors.is_active, 1),
          eq(users.is_active, 1),
          eq(users.is_deleted, 0),
        ),
      ),
  );
  const uniqueIds = Array.from(new Set(mentors.map((m) => m.mentor_id)));
  if (uniqueIds.length === 0) return;
  const now = new Date().toISOString();
  await runDbQuery('notifyClubMentors.insert', () =>
    db.insert(notifications).values(
      uniqueIds.map((mentorId) => ({
        recipient_id: mentorId,
        title,
        body,
        category: 'achievement',
        is_read: 0,
        is_dismissed: 0,
        created_at: now,
      })),
    ),
  );
}

export interface LeaderboardEntry {
  studentId: number;
  rank: number;
  studentName: string;
  avatarId: string;
  score: number;
}

export async function computeLeaderboard(clubId?: number): Promise<LeaderboardEntry[]> {
  return runDbQuery('computeLeaderboard', async () => {
    const studentRows = await db
      .select({
        id: users.id,
        full_name: users.full_name,
        avatar_id: users.avatar_id,
      })
      .from(users)
      .where(and(eq(users.role, 'student'), eq(users.is_deleted, 0)));

    const approvedQuery = clubId
      ? db
          .select({
            student_id: achievements.student_id,
            score: achievements.score,
          })
          .from(achievements)
          .where(and(eq(achievements.status, 'Approved'), eq(achievements.club_id, clubId)))
      : db
          .select({
            student_id: achievements.student_id,
            score: achievements.score,
          })
          .from(achievements)
          .where(eq(achievements.status, 'Approved'));

    const approvedRows = await approvedQuery;

    const scoreMap = new Map<number, number>();
    const hasApprovedInClub = new Set<number>();
    for (const a of approvedRows) {
      scoreMap.set(a.student_id, (scoreMap.get(a.student_id) || 0) + Number(a.score || 0));
      hasApprovedInClub.add(a.student_id);
    }

    let eligibleStudents = studentRows;
    if (clubId) {
      const activeMembers = await db
        .select({ student_id: clubMembers.student_id })
        .from(clubMembers)
        .where(and(eq(clubMembers.club_id, clubId), eq(clubMembers.is_active, 1)));
      const activeMemberSet = new Set(activeMembers.map((m) => m.student_id));
      eligibleStudents = studentRows.filter(
        (s) => activeMemberSet.has(s.id) || hasApprovedInClub.has(s.id),
      );
    }

    const sorted = eligibleStudents
      .map((s) => ({
        studentId: s.id,
        studentName: s.full_name,
        avatarId: s.avatar_id || 'avatar_1',
        score: scoreMap.get(s.id) || 0,
      }))
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.studentName.localeCompare(b.studentName);
      });

    let currentRank = 0;
    let lastScore: number | null = null;
    return sorted.map((r, idx) => {
      if (lastScore === null || r.score < lastScore) {
        currentRank = idx + 1;
        lastScore = r.score;
      }
      return {
        studentId: r.studentId,
        rank: currentRank,
        studentName: r.studentName,
        avatarId: r.avatarId,
        score: r.score,
      };
    });
  });
}
