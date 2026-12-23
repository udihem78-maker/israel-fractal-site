import { pgTable, text, jsonb, timestamp, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const bodySourcesTable = pgTable("body_sources", {
  key: text("key").primaryKey(),
  snapshot: jsonb("snapshot"),
  lastAttempt: timestamp("last_attempt", { withTimezone: true }),
  nextAttempt: timestamp("next_attempt", { withTimezone: true }),
  error: text("error"),
  running: boolean("running").notNull().default(false),
});
export const insertBodySourceSchema = createInsertSchema(bodySourcesTable);
export type BodySourceRow = typeof bodySourcesTable.$inferSelect;
