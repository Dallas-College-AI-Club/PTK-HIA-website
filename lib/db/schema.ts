import { pgTable, timestamp, varchar } from "drizzle-orm/pg-core";

/**
 * Persisted "Get Connected" triage requests (issue #11).
 *
 * Column lengths and nullability match `contactRequestSchema` in
 * `lib/contact-request.ts`, using `request_id` (`GC-YYYYMMDD-XXXXX`) as the
 * primary key so DB records and staff emails share one identifier.
 *
 * Blank optional fields (`email`, `phone`, `notes`) are normalized to `NULL`.
 */
export const contactRequestsTable = pgTable("contact_requests", {
   requestId: varchar("request_id", { length: 32 }).primaryKey(),
   fullName: varchar("full_name", { length: 200 }).notNull(),
   email: varchar("email", { length: 320 }),
   phone: varchar("phone", { length: 40 }),
   preferredLanguage: varchar("preferred_language", { length: 16 }).notNull(),
   situation: varchar("situation", { length: 32 }).notNull(),
   helpWith: varchar("help_with", { length: 32 }).notNull(),
   notes: varchar("notes", { length: 2000 }),
   createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type ContactRequestRow = typeof contactRequestsTable.$inferSelect;
export type NewContactRequestRow = typeof contactRequestsTable.$inferInsert;
