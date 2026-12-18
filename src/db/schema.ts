import { relations } from 'drizzle-orm';
import { boolean, doublePrecision, integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const verificationCases = pgTable('verification_cases', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  verdict: text('verdict').notNull(),
  calibratedScore: integer('calibrated_score').notNull(),
  cvDistance: doublePrecision('cv_distance').notNull(),
  thresholdUsed: doublePrecision('threshold_used').notNull(),
  trainingConsent: boolean('training_consent').notNull().default(false),
  imageADataUrl: text('image_a_data_url'),
  imageBDataUrl: text('image_b_data_url'),
  reportJson: text('report_json').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  cases: many(verificationCases),
}));

export const verificationCasesRelations = relations(verificationCases, ({ one }) => ({
  owner: one(users, {
    fields: [verificationCases.userId],
    references: [users.id],
  }),
}));
