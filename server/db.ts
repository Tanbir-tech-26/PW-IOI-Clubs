import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { sql } from 'drizzle-orm';
import { db, pool } from '../src/db/index.ts';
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
  users,
} from '../src/db/schema.ts';

export { db, pool };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DATA_DIR = path.resolve(__dirname, '..', 'data');
export const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(BACKUPS_DIR, { recursive: true });

export async function runDbQuery<T>(label: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    console.error(`Database query failed (${label}):`, error);
    throw new Error('Database operation failed. Please try again later.', { cause: error });
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || storedHash === 'UNCLAIMED' || !storedHash.startsWith('scrypt$')) {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, hashHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function normalizeDedupeKey(
  studentId: number,
  clubId: number,
  title: string,
  achievementDate: string,
): string {
  return `${studentId}|${clubId}|${title.trim().toLowerCase().replace(/\s+/g, ' ')}|${achievementDate.trim()}`;
}

export async function createJsonBackupSnapshot(
  actorId: number | null,
  actorName: string,
  backupType: 'manual' | 'pre_restore_safety',
  notes = '',
) {
  return runDbQuery('createJsonBackupSnapshot', async () => {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const randomSuffix = crypto.randomBytes(3).toString('hex');
    const filename = `backup_${backupType}_${timestamp}_${randomSuffix}.json`;
    const targetPath = path.resolve(BACKUPS_DIR, filename);
    if (!targetPath.startsWith(BACKUPS_DIR + path.sep)) {
      throw new Error('Invalid backup target path.');
    }

    const [
      userRows,
      clubRows,
      memberRows,
      mentorRows,
      achievementRows,
      auditRows,
      activityRows,
      notificationRows,
      publicLinkRows,
      settingsRows,
    ] = await Promise.all([
      db.select().from(users),
      db.select().from(clubs),
      db.select().from(clubMembers),
      db.select().from(clubMentors),
      db.select().from(achievements),
      db.select().from(auditLogs),
      db.select().from(activityLogs),
      db.select().from(notifications),
      db.select().from(publicLeaderboardLinks),
      db.select().from(collegeSettings),
    ]);

    const data: Record<string, any[]> = {
      users: userRows,
      clubs: clubRows,
      club_members: memberRows,
      club_mentors: mentorRows,
      achievements: achievementRows,
      audit_logs: auditRows,
      activity_logs: activityRows,
      notifications: notificationRows,
      public_leaderboard_links: publicLinkRows,
      college_settings: settingsRows,
    };

    const counts: Record<string, number> = {};
    for (const [k, rows] of Object.entries(data)) {
      counts[k] = rows.length;
    }

    const payload = JSON.stringify(
      {
        schemaVersion: '2.0',
        createdAt: new Date().toISOString(),
        backupType,
        createdBy: actorName,
        notes,
        counts,
        data,
      },
      null,
      2,
    );

    fs.writeFileSync(targetPath, payload, 'utf-8');
    const sizeBytes = Buffer.byteLength(payload, 'utf-8');
    const now = new Date().toISOString();

    const [inserted] = await db
      .insert(backups)
      .values({
        filename,
        backup_type: backupType,
        status: 'success',
        size_bytes: sizeBytes,
        record_counts_json: JSON.stringify(counts),
        created_by_id: actorId,
        created_by_name: actorName,
        notes,
        created_at: now,
      })
      .returning();

    return {
      id: inserted.id,
      filename,
      backup_type: backupType,
      status: 'success',
      size_bytes: sizeBytes,
      record_counts: counts,
      created_by_name: actorName,
      notes,
      created_at: now,
    };
  });
}

export async function restoreFromBackupData(data: Record<string, any[]>) {
  return runDbQuery('restoreFromBackupData', async () => {
    await db.transaction(async (tx) => {
      // Clear dependent tables in reverse FK order (preserve backups and sessions references safely)
      await tx.delete(notifications);
      await tx.delete(activityLogs);
      await tx.delete(auditLogs);
      await tx.delete(publicLeaderboardLinks);
      await tx.delete(achievements);
      await tx.delete(clubMentors);
      await tx.delete(clubMembers);
      await tx.delete(clubs);
      await tx.delete(collegeSettings);
      await tx.delete(users);

      const settingsRows = Array.isArray(data.college_settings) ? data.college_settings : [];
      if (settingsRows.length > 0) {
        await tx.insert(collegeSettings).values(settingsRows);
      }

      const userRows = Array.isArray(data.users)
        ? data.users.map((u) => ({
            id: u.id,
            uid: u.uid ?? null,
            role: u.role,
            institutional_id: u.institutional_id,
            email: u.email,
            full_name: u.full_name,
            department: u.department ?? '',
            batch_year: u.batch_year ?? '',
            avatar_id: u.avatar_id ?? 'avatar_1',
            password_hash: u.password_hash,
            is_active: Number(u.is_active ?? 1),
            is_deleted: Number(u.is_deleted ?? 0),
            created_at: u.created_at,
            updated_at: u.updated_at,
          }))
        : [];
      if (userRows.length > 0) {
        await tx.insert(users).values(userRows);
      }

      const clubRows = Array.isArray(data.clubs) ? data.clubs : [];
      if (clubRows.length > 0) {
        await tx.insert(clubs).values(clubRows);
      }

      const memberRows = Array.isArray(data.club_members) ? data.club_members : [];
      if (memberRows.length > 0) {
        await tx.insert(clubMembers).values(memberRows);
      }

      const mentorRows = Array.isArray(data.club_mentors) ? data.club_mentors : [];
      if (mentorRows.length > 0) {
        await tx.insert(clubMentors).values(mentorRows);
      }

      const achievementRows = Array.isArray(data.achievements) ? data.achievements : [];
      if (achievementRows.length > 0) {
        await tx.insert(achievements).values(achievementRows);
      }

      const linkRows = Array.isArray(data.public_leaderboard_links) ? data.public_leaderboard_links : [];
      if (linkRows.length > 0) {
        await tx.insert(publicLeaderboardLinks).values(linkRows);
      }

      const auditRows = Array.isArray(data.audit_logs) ? data.audit_logs : [];
      if (auditRows.length > 0) {
        await tx.insert(auditLogs).values(auditRows);
      }

      const activityRows = Array.isArray(data.activity_logs) ? data.activity_logs : [];
      if (activityRows.length > 0) {
        await tx.insert(activityLogs).values(activityRows);
      }

      const notificationRows = Array.isArray(data.notifications) ? data.notifications : [];
      if (notificationRows.length > 0) {
        await tx.insert(notifications).values(notificationRows);
      }

      // Sync serial sequences after restoring explicit IDs
      const seqTables = [
        'users',
        'clubs',
        'club_members',
        'club_mentors',
        'achievements',
        'public_leaderboard_links',
        'audit_logs',
        'activity_logs',
        'notifications',
      ];
      for (const tbl of seqTables) {
        await tx.execute(
          sql.raw(
            `SELECT setval(pg_get_serial_sequence('${tbl}', 'id'), COALESCE((SELECT MAX(id) FROM ${tbl}), 1), true)`,
          ),
        );
      }
    });
  });
}

export function resolveSafeBackupPath(filename: string): string {
  if (!/^[a-zA-Z0-9._-]+\.json$/.test(filename)) {
    throw new Error('Invalid backup filename.');
  }
  const resolved = path.resolve(BACKUPS_DIR, filename);
  if (!resolved.startsWith(BACKUPS_DIR + path.sep)) {
    throw new Error('Backup path escapes backup directory.');
  }
  return resolved;
}
