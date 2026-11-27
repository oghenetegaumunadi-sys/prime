import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  avatarUrl: text('avatar_url'),
  defaultPlatform: text('default_platform').default('meet').notNull(),
  autoRecordScreen: boolean('auto_record_screen').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const meetings = pgTable('meetings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  platform: text('platform').notNull(), // 'zoom' | 'teams' | 'meet'
  meetingUrl: text('meeting_url'),
  botJoinStatus: text('bot_join_status').default('ready').notNull(), // 'ready' | 'recording' | 'processing' | 'completed'
  durationSeconds: integer('duration_seconds').default(0).notNull(),
  participants: jsonb('participants').$type<string[]>().default([]).notNull(),
  summary: text('summary'),
  keyDecisions: jsonb('key_decisions').$type<string[]>().default([]).notNull(),
  topics: jsonb('topics').$type<string[]>().default([]).notNull(),
  hasScreenRecording: boolean('has_screen_recording').default(false).notNull(),
  shareToken: text('share_token').unique(),
  isPublic: boolean('is_public').default(false).notNull(),
  recordedAt: timestamp('recorded_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const transcriptSegments = pgTable('transcript_segments', {
  id: serial('id').primaryKey(),
  meetingId: integer('meeting_id')
    .references(() => meetings.id, { onDelete: 'cascade' })
    .notNull(),
  speaker: text('speaker').notNull(),
  text: text('text').notNull(),
  timestampSeconds: integer('timestamp_seconds').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const actionItems = pgTable('action_items', {
  id: serial('id').primaryKey(),
  meetingId: integer('meeting_id')
    .references(() => meetings.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  assignee: text('assignee').default('Unassigned').notNull(),
  dueDate: text('due_date'),
  priority: text('priority').default('medium').notNull(), // 'low' | 'medium' | 'high'
  completed: boolean('completed').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const platformConnections = pgTable('platform_connections', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  platform: text('platform').notNull(), // 'zoom' | 'teams' | 'meet'
  workspaceEmail: text('workspace_email'),
  autoJoin: boolean('auto_join').default(true).notNull(),
  captureScreen: boolean('capture_screen').default(true).notNull(),
  captureSystemAudio: boolean('capture_system_audio').default(true).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  meetings: many(meetings),
  actionItems: many(actionItems),
  platformConnections: many(platformConnections),
}));

export const meetingsRelations = relations(meetings, ({ one, many }) => ({
  user: one(users, {
    fields: [meetings.userId],
    references: [users.id],
  }),
  transcriptSegments: many(transcriptSegments),
  actionItems: many(actionItems),
}));

export const transcriptSegmentsRelations = relations(
  transcriptSegments,
  ({ one }) => ({
    meeting: one(meetings, {
      fields: [transcriptSegments.meetingId],
      references: [meetings.id],
    }),
  })
);

export const actionItemsRelations = relations(actionItems, ({ one }) => ({
  meeting: one(meetings, {
    fields: [actionItems.meetingId],
    references: [meetings.id],
  }),
  user: one(users, {
    fields: [actionItems.userId],
    references: [users.id],
  }),
}));

export const platformConnectionsRelations = relations(
  platformConnections,
  ({ one }) => ({
    user: one(users, {
      fields: [platformConnections.userId],
      references: [users.id],
    }),
  })
);
