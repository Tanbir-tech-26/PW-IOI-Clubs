import { relations } from 'drizzle-orm';
import { index, integer, pgTable, serial, text } from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').unique(),
    role: text('role').notNull(), // 'student' | 'mentor' | 'admin'
    institutional_id: text('institutional_id').notNull().unique(),
    email: text('email').notNull().unique(),
    full_name: text('full_name').notNull(),
    department: text('department').notNull().default(''),
    batch_year: text('batch_year').notNull().default(''),
    avatar_id: text('avatar_id').notNull().default('avatar_1'),
    password_hash: text('password_hash').notNull(),
    is_active: integer('is_active').notNull().default(1),
    is_deleted: integer('is_deleted').notNull().default(0),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [index('idx_users_role').on(table.role)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: serial('id').primaryKey(),
    user_id: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    token_hash: text('token_hash').notNull().unique(),
    expires_at: text('expires_at').notNull(),
    revoked: integer('revoked').notNull().default(0),
    created_at: text('created_at').notNull(),
  },
  (table) => [
    index('idx_sessions_token').on(table.token_hash),
    index('idx_sessions_user').on(table.user_id),
  ],
);

export const clubs = pgTable('clubs', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  is_deleted: integer('is_deleted').notNull().default(0),
  deleted_at: text('deleted_at'),
  created_at: text('created_at').notNull(),
  updated_at: text('updated_at').notNull(),
});

export const clubMembers = pgTable(
  'club_members',
  {
    id: serial('id').primaryKey(),
    club_id: integer('club_id')
      .notNull()
      .references(() => clubs.id),
    student_id: integer('student_id')
      .notNull()
      .references(() => users.id),
    joined_at: text('joined_at').notNull(),
    removed_at: text('removed_at'),
    is_active: integer('is_active').notNull().default(1),
  },
  (table) => [
    index('idx_club_members_club').on(table.club_id, table.is_active),
    index('idx_club_members_student').on(table.student_id, table.is_active),
  ],
);

export const clubMentors = pgTable(
  'club_mentors',
  {
    id: serial('id').primaryKey(),
    club_id: integer('club_id')
      .notNull()
      .references(() => clubs.id),
    mentor_id: integer('mentor_id')
      .notNull()
      .references(() => users.id),
    assigned_at: text('assigned_at').notNull(),
    removed_at: text('removed_at'),
    is_active: integer('is_active').notNull().default(1),
  },
  (table) => [
    index('idx_club_mentors_club').on(table.club_id, table.is_active),
    index('idx_club_mentors_mentor').on(table.mentor_id, table.is_active),
  ],
);

export const achievements = pgTable(
  'achievements',
  {
    id: serial('id').primaryKey(),
    student_id: integer('student_id')
      .notNull()
      .references(() => users.id),
    club_id: integer('club_id')
      .notNull()
      .references(() => clubs.id),
    club_name_snapshot: text('club_name_snapshot').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    category: text('category').notNull(), // 'On-campus' | 'Off-campus'
    achievement_date: text('achievement_date').notNull(),
    submission_date: text('submission_date').notNull(),
    status: text('status').notNull().default('Pending'), // 'Pending' | 'Approved' | 'Rejected' | 'Cancelled'
    score: integer('score'),
    rejection_reason: text('rejection_reason'),
    reviewed_by_mentor_id: integer('reviewed_by_mentor_id').references(() => users.id),
    reviewed_by_name_snapshot: text('reviewed_by_name_snapshot'),
    reviewed_at: text('reviewed_at'),
    cancelled_at: text('cancelled_at'),
    dedupe_key: text('dedupe_key').notNull(),
    created_at: text('created_at').notNull(),
    updated_at: text('updated_at').notNull(),
  },
  (table) => [
    index('idx_achievements_student').on(table.student_id, table.status),
    index('idx_achievements_club').on(table.club_id, table.status),
    index('idx_achievements_dedupe').on(table.dedupe_key),
  ],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actor_id: integer('actor_id').references(() => users.id),
    actor_name: text('actor_name').notNull(),
    actor_role: text('actor_role').notNull(),
    entity_type: text('entity_type').notNull(),
    entity_id: integer('entity_id'),
    action: text('action').notNull(),
    field_changed: text('field_changed'),
    old_value: text('old_value'),
    new_value: text('new_value'),
    details: text('details'),
    created_at: text('created_at').notNull(),
  },
  (table) => [index('idx_audit_entity').on(table.entity_type, table.entity_id)],
);

export const activityLogs = pgTable(
  'activity_logs',
  {
    id: serial('id').primaryKey(),
    user_id: integer('user_id').references(() => users.id),
    actor_id: integer('actor_id').references(() => users.id),
    actor_name: text('actor_name').notNull(),
    scope: text('scope').notNull(),
    action_type: text('action_type').notNull(),
    summary: text('summary').notNull(),
    club_id: integer('club_id'),
    created_at: text('created_at').notNull(),
  },
  (table) => [index('idx_activity_created').on(table.created_at)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    recipient_id: integer('recipient_id')
      .notNull()
      .references(() => users.id),
    title: text('title').notNull(),
    body: text('body').notNull(),
    category: text('category').notNull(),
    is_read: integer('is_read').notNull().default(0),
    is_dismissed: integer('is_dismissed').notNull().default(0),
    created_at: text('created_at').notNull(),
  },
  (table) => [
    index('idx_notifications_recipient').on(table.recipient_id, table.is_dismissed),
  ],
);

export const publicLeaderboardLinks = pgTable('public_leaderboard_links', {
  id: serial('id').primaryKey(),
  scope_type: text('scope_type').notNull(), // 'overall' | 'club'
  club_id: integer('club_id').references(() => clubs.id),
  token: text('token').notNull().unique(),
  is_active: integer('is_active').notNull().default(1),
  created_by: integer('created_by').references(() => users.id),
  created_at: text('created_at').notNull(),
  revoked_at: text('revoked_at'),
});

export const collegeSettings = pgTable('college_settings', {
  id: integer('id').primaryKey(),
  college_name: text('college_name').notNull().default('PW Institute of Innovation'),
  college_logo_url: text('college_logo_url')
    .notNull()
    .default('https://dfhe5ze0n4pxu.cloudfront.net/College/Logos/Logo-1716901053314.png'),
  academic_year: text('academic_year').notNull().default('2026-2027'),
  date_format: text('date_format').notNull().default('DD/MM/YYYY'),
  time_format: text('time_format').notNull().default('12h'),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  retention_days: integer('retention_days').notNull().default(365),
  updated_at: text('updated_at').notNull(),
});

export const backups = pgTable('backups', {
  id: serial('id').primaryKey(),
  filename: text('filename').notNull().unique(),
  backup_type: text('backup_type').notNull(), // 'manual' | 'pre_restore_safety'
  status: text('status').notNull(), // 'success' | 'failed'
  size_bytes: integer('size_bytes').notNull().default(0),
  record_counts_json: text('record_counts_json').notNull(),
  created_by_id: integer('created_by_id').references(() => users.id),
  created_by_name: text('created_by_name').notNull(),
  notes: text('notes').notNull().default(''),
  created_at: text('created_at').notNull(),
});

// Drizzle Relations
export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  clubMemberships: many(clubMembers),
  clubMentorships: many(clubMentors),
  achievements: many(achievements, { relationName: 'studentAchievements' }),
  reviewedAchievements: many(achievements, { relationName: 'mentorReviewedAchievements' }),
  notifications: many(notifications),
}));

export const clubsRelations = relations(clubs, ({ many }) => ({
  members: many(clubMembers),
  mentors: many(clubMentors),
  achievements: many(achievements),
  publicLinks: many(publicLeaderboardLinks),
}));

export const clubMembersRelations = relations(clubMembers, ({ one }) => ({
  club: one(clubs, { fields: [clubMembers.club_id], references: [clubs.id] }),
  student: one(users, { fields: [clubMembers.student_id], references: [users.id] }),
}));

export const clubMentorsRelations = relations(clubMentors, ({ one }) => ({
  club: one(clubs, { fields: [clubMentors.club_id], references: [clubs.id] }),
  mentor: one(users, { fields: [clubMentors.mentor_id], references: [users.id] }),
}));

export const achievementsRelations = relations(achievements, ({ one }) => ({
  student: one(users, {
    fields: [achievements.student_id],
    references: [users.id],
    relationName: 'studentAchievements',
  }),
  club: one(clubs, { fields: [achievements.club_id], references: [clubs.id] }),
  reviewer: one(users, {
    fields: [achievements.reviewed_by_mentor_id],
    references: [users.id],
    relationName: 'mentorReviewedAchievements',
  }),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.user_id], references: [users.id] }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  recipient: one(users, { fields: [notifications.recipient_id], references: [users.id] }),
}));

export const publicLeaderboardLinksRelations = relations(publicLeaderboardLinks, ({ one }) => ({
  club: one(clubs, { fields: [publicLeaderboardLinks.club_id], references: [clubs.id] }),
  creator: one(users, { fields: [publicLeaderboardLinks.created_by], references: [users.id] }),
}));
