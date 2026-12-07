import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import {
  WHATSAPP_ATTRIBUTIONS,
  WHATSAPP_DIRECTIONS,
  WHATSAPP_EVENT_KINDS,
  WHATSAPP_INBOUND_ACTOR_LABEL,
  WHATSAPP_MATCH_STATUSES,
  WHATSAPP_MAX_MEDIA_BYTES,
  WHATSAPP_SENT_VIA,
} from "@/constants/whatsapp";
import { actorTypeEnum } from "./actors";
import { users } from "./identity";
import { persons } from "./persons";

const E164_PATTERN = "^\\+[1-9][0-9]{6,14}$";

export const whatsappEventKindEnum = pgEnum("whatsapp_event_kind", WHATSAPP_EVENT_KINDS);
export const whatsappDirectionEnum = pgEnum("whatsapp_direction", WHATSAPP_DIRECTIONS);
export const whatsappSentViaEnum = pgEnum("whatsapp_sent_via", WHATSAPP_SENT_VIA);
export const whatsappAttributionEnum = pgEnum("whatsapp_attribution", WHATSAPP_ATTRIBUTIONS);
export const whatsappMatchStatusEnum = pgEnum("whatsapp_match_status", WHATSAPP_MATCH_STATUSES);

export const whatsappDeviceOwners = pgTable(
  "whatsapp_device_owners",
  {
    instance: text("instance").notNull(),
    deviceSource: text("device_source").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ name: "whatsapp_device_owners_pk", columns: [t.instance, t.deviceSource] })],
);

export const personPhoneIndex = pgTable(
  "person_phone_index",
  {
    personId: uuid("person_id")
      .notNull()
      .references(() => persons.id, { onDelete: "cascade" }),
    e164: text("e164").notNull(),
    sourceValue: text("source_value").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "person_phone_index_pk", columns: [t.personId, t.e164] }),
    index("person_phone_index_e164_idx").on(t.e164),
    check("person_phone_index_e164_ck", sql`${t.e164} ~ ${sql.raw(`'${E164_PATTERN}'`)}`),
  ],
);

export const whatsappEvents = pgTable(
  "whatsapp_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    instance: text("instance").notNull(),
    externalId: text("external_id").notNull(),
    kind: whatsappEventKindEnum("kind").notNull(),
    direction: whatsappDirectionEnum("direction").notNull(),
    contactE164: text("contact_e164"),
    contactJid: text("contact_jid").notNull(),
    pushName: text("push_name"),
    body: text("body"),
    mediaType: text("media_type"),
    mediaObjectKey: text("media_object_key"),
    mediaBytes: integer("media_bytes"),
    callIsVideo: boolean("call_is_video"),
    personId: uuid("person_id").references(() => persons.id),
    dealIds: uuid("deal_ids").array().notNull().default(sql`'{}'`),
    matchStatus: whatsappMatchStatusEnum("match_status").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    actorType: actorTypeEnum("actor_type").notNull(),
    actorId: uuid("actor_id").references(() => users.id),
    actorLabel: text("actor_label").notNull(),
    sentVia: whatsappSentViaEnum("sent_via"),
    deviceSource: text("device_source"),
    attribution: whatsappAttributionEnum("attribution"),
    claimedByUserId: uuid("claimed_by_user_id").references(() => users.id),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    rawPayloadSha256: text("raw_payload_sha256").notNull(),
  },
  (t) => [
    unique("whatsapp_events_instance_external_uq").on(t.instance, t.externalId, t.kind),
    index("whatsapp_events_person_idx").on(t.personId, t.occurredAt),
    index("whatsapp_events_deals_idx").using("gin", t.dealIds),
    index("whatsapp_events_unmatched_idx")
      .on(t.contactJid)
      .where(sql`${t.matchStatus} <> 'matched'`),
    index("whatsapp_events_unattributed_idx")
      .on(t.occurredAt)
      .where(sql`${t.attribution} = 'unidentified'`),
    check(
      "whatsapp_events_inbound_ck",
      sql`${t.direction} <> 'inbound' OR (${t.actorType} = 'system' AND ${t.actorId} IS NULL AND ${t.actorLabel} = ${sql.raw(`'${WHATSAPP_INBOUND_ACTOR_LABEL}'`)} AND ${t.sentVia} IS NULL AND ${t.attribution} IS NULL)`,
    ),
    check(
      "whatsapp_events_outbound_ck",
      sql`${t.direction} <> 'outbound' OR (${t.sentVia} IS NOT NULL AND ${t.attribution} IS NOT NULL AND ${t.actorType} IN ('human', 'ai_agent') AND (${t.actorType} <> 'ai_agent' OR (${t.sentVia} = 'crm' AND ${t.attribution} = 'crm_sender')) AND ((${t.attribution} = 'unidentified') = (${t.actorId} IS NULL)) AND (${t.attribution} <> 'crm_sender' OR ${t.sentVia} = 'crm') AND (${t.attribution} <> 'claimed' OR ${t.claimedByUserId} = ${t.actorId}))`,
    ),
    check(
      "whatsapp_events_call_direction_ck",
      sql`${t.kind} <> 'call_outgoing' OR ${t.direction} = 'outbound'`,
    ),
    check(
      "whatsapp_events_e164_ck",
      sql`${t.contactE164} IS NULL OR ${t.contactE164} ~ ${sql.raw(`'${E164_PATTERN}'`)}`,
    ),
    check(
      "whatsapp_events_media_bytes_ck",
      sql`${t.mediaBytes} IS NULL OR ${t.mediaBytes} <= ${sql.raw(String(WHATSAPP_MAX_MEDIA_BYTES))}`,
    ),
  ],
);

export type WhatsappEvent = typeof whatsappEvents.$inferSelect;
export type NewWhatsappEvent = typeof whatsappEvents.$inferInsert;
