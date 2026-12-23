import { pgTable, text, jsonb, timestamp, boolean, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

export const governmentSourcesTable = pgTable("government_sources", {
  key: text("key").primaryKey(),
  snapshot: jsonb("snapshot"),
  lastAttempt: timestamp("last_attempt", { withTimezone: true }),
  nextAttempt: timestamp("next_attempt", { withTimezone: true }),
  error: text("error"),
  failures: integer("failures").notNull().default(0),
  running: boolean("running").notNull().default(false),
});
export const insertGovernmentSourceSchema = createInsertSchema(governmentSourcesTable);
export type GovernmentSourceRow = typeof governmentSourcesTable.$inferSelect;
