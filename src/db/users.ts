import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export type DbUser = typeof users.$inferSelect;

export async function findUserByUid(uid: string): Promise<DbUser | null> {
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed (findUserByUid):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function findUserByEmail(email: string): Promise<DbUser | null> {
  try {
    const normalized = email.trim().toLowerCase();
    const rows = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${normalized}`)
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed (findUserByEmail):', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export interface FirebaseSyncResult {
  ok: boolean;
  user?: DbUser;
  status?: number;
  error?: string;
}

export async function linkOrSyncFirebaseUser(params: {
  uid: string;
  email: string;
  displayName?: string;
  expectedRole?: 'student' | 'mentor' | 'admin';
}): Promise<FirebaseSyncResult> {
  try {
    const normalizedEmail = params.email.trim().toLowerCase();
    const now = new Date().toISOString();

    // 1. Check by Firebase UID first
    const byUid = await db
      .select()
      .from(users)
      .where(eq(users.uid, params.uid))
      .limit(1);

    let matched = byUid[0];

    // 2. Fall back to matching an existing institutional directory email
    if (!matched) {
      const byEmail = await db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${normalizedEmail}`)
        .limit(1);

      if (byEmail[0]) {
        const updated = await db
          .update(users)
          .set({ uid: params.uid, updated_at: now })
          .where(eq(users.id, byEmail[0].id))
          .returning();
        matched = updated[0];
      }
    }

    // 3. If still not in the directory, only auto-provision as a Student when signing into Student portal
    //    (prevents privilege escalation into Mentor or Admin roles for unrecognized emails)
    if (!matched) {
      if (params.expectedRole && params.expectedRole !== 'student') {
        return {
          ok: false,
          status: 403,
          error: `No ${params.expectedRole} account is registered for ${params.email}. Contact your administrator or sign in with your institutional ID.`,
        };
      }

      const fallbackId = `PW-G-${params.uid.slice(0, 8).toUpperCase()}`;
      const fullName = (params.displayName || normalizedEmail.split('@')[0] || 'Student User').trim();

      const inserted = await db
        .insert(users)
        .values({
          uid: params.uid,
          role: 'student',
          institutional_id: fallbackId,
          email: normalizedEmail,
          full_name: fullName,
          department: 'School of Technology',
          batch_year: '2026-2030',
          avatar_id: 'avatar_1',
          password_hash: 'UNCLAIMED',
          is_active: 1,
          is_deleted: 0,
          created_at: now,
          updated_at: now,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: normalizedEmail,
            updated_at: now,
          },
        })
        .returning();

      matched = inserted[0];
    }

    if (!matched) {
      return { ok: false, status: 500, error: 'Unable to synchronize account profile.' };
    }
    if (matched.is_deleted) {
      return { ok: false, status: 403, error: 'This account has been deactivated.' };
    }
    if (!matched.is_active) {
      return { ok: false, status: 403, error: 'Your account is currently suspended. Contact an Administrator.' };
    }
    if (params.expectedRole && matched.role !== params.expectedRole) {
      const roleLabels: Record<string, string> = {
        student: 'Student',
        mentor: 'Club Mentor',
        admin: 'Admin',
      };
      return {
        ok: false,
        status: 403,
        error: `This Google account is registered as a ${roleLabels[matched.role] || matched.role}. Please switch to the ${roleLabels[matched.role] || matched.role} tab to sign in.`,
      };
    }

    return { ok: true, user: matched };
  } catch (error) {
    console.error('Database query failed (linkOrSyncFirebaseUser):', error);
    throw new Error('Authentication sync failed. Please try again later.', { cause: error });
  }
}
