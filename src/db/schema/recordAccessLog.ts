import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import {
  currentActorIdColumn,
  currentActorLabelColumn,
  currentActorTypeColumn,
  currentViaClientColumn,
} from "./actors";
import { recordAccessActionEnum } from "./recordTypes";

export const recordAccessLog = pgTable(
  "record_access_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorType: currentActorTypeColumn("actor_type"),
    actorId: currentActorIdColumn("actor_id"),
    actorLabel: currentActorLabelColumn("actor_label"),
    viaClientId: currentViaClientColumn("via_client_id"),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id"),
    action: recordAccessActionEnum("action").notNull(),
    resultCount: integer("result_count"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("record_access_log_entity_idx").on(t.entityType, t.entityId, t.createdAt),
    index("record_access_log_actor_idx").on(t.actorId, t.createdAt),
  ],
);

export type RecordAccessLogRow = typeof recordAccessLog.$inferSelect;
