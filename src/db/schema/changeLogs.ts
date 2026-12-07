import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import {
  currentActorLabelColumn,
  currentActorTypeColumn,
  currentViaClientColumn,
} from "./actors";
import { users } from "./identity";

export const changeLogs = pgTable(
  "change_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    field: text("field").notNull(),
    oldValue: jsonb("old_value").$type<unknown>(),
    newValue: jsonb("new_value").$type<unknown>(),
    actorId: uuid("actor_id").references(() => users.id),
    actorType: currentActorTypeColumn("actor_type"),
    actorLabel: currentActorLabelColumn("actor_label"),
    viaClientId: currentViaClientColumn("via_client_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("change_logs_entity_idx").on(t.entityType, t.entityId, t.createdAt),
    index("change_logs_actor_type_idx").on(t.actorType, t.createdAt),
  ],
);

export type ChangeLogRow = typeof changeLogs.$inferSelect;
export type NewChangeLog = typeof changeLogs.$inferInsert;
