CREATE TYPE "whatsapp_event_kind" AS ENUM ('message', 'call_incoming', 'call_missed', 'call_rejected', 'call_outgoing');--> statement-breakpoint
CREATE TYPE "whatsapp_direction" AS ENUM ('inbound', 'outbound');--> statement-breakpoint
CREATE TYPE "whatsapp_sent_via" AS ENUM ('phone', 'linked_device', 'crm');--> statement-breakpoint
CREATE TYPE "whatsapp_attribution" AS ENUM ('crm_sender', 'device_owner', 'claimed', 'unidentified');--> statement-breakpoint
CREATE TABLE "whatsapp_device_owners" (
	"instance" text NOT NULL,
	"device_source" text NOT NULL,
	"user_id" uuid NOT NULL REFERENCES "users"("id"),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_device_owners_pk" PRIMARY KEY ("instance", "device_source")
);--> statement-breakpoint
CREATE TABLE "person_phone_index" (
	"person_id" uuid NOT NULL REFERENCES "persons"("id") ON DELETE cascade,
	"e164" text NOT NULL,
	"source_value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "person_phone_index_pk" PRIMARY KEY ("person_id", "e164"),
	CONSTRAINT "person_phone_index_e164_ck" CHECK ("e164" ~ '^\+[1-9][0-9]{6,14}$')
);--> statement-breakpoint
CREATE INDEX "person_phone_index_e164_idx" ON "person_phone_index" ("e164");--> statement-breakpoint
CREATE TABLE "whatsapp_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"instance" text NOT NULL,
	"external_id" text NOT NULL,
	"kind" "whatsapp_event_kind" NOT NULL,
	"direction" "whatsapp_direction" NOT NULL,
	"contact_e164" text,
	"contact_jid" text NOT NULL,
	"push_name" text,
	"body" text,
	"media_type" text,
	"media_object_key" text,
	"media_bytes" integer,
	"call_is_video" boolean,
	"person_id" uuid REFERENCES "persons"("id"),
	"deal_ids" uuid[] DEFAULT '{}' NOT NULL,
	"match_status" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_type" "actor_type" NOT NULL,
	"actor_id" uuid REFERENCES "users"("id"),
	"actor_label" text NOT NULL,
	"sent_via" "whatsapp_sent_via",
	"device_source" text,
	"attribution" "whatsapp_attribution",
	"claimed_by_user_id" uuid REFERENCES "users"("id"),
	"claimed_at" timestamp with time zone,
	"raw_payload_sha256" text NOT NULL,
	CONSTRAINT "whatsapp_events_instance_external_uq" UNIQUE ("instance", "external_id", "kind"),
	CONSTRAINT "whatsapp_events_match_ck" CHECK ("match_status" IN ('matched', 'ambiguous', 'unmatched')),
	CONSTRAINT "whatsapp_events_inbound_ck" CHECK (
		"direction" <> 'inbound' OR (
			"actor_type" = 'system' AND "actor_id" IS NULL AND "actor_label" = 'WhatsApp inbound'
			AND "sent_via" IS NULL AND "attribution" IS NULL
		)
	),
	CONSTRAINT "whatsapp_events_outbound_ck" CHECK (
		"direction" <> 'outbound' OR (
			"sent_via" IS NOT NULL AND "attribution" IS NOT NULL
			AND "actor_type" IN ('human', 'ai_agent')
			AND ("actor_type" <> 'ai_agent' OR ("sent_via" = 'crm' AND "attribution" = 'crm_sender'))
			AND ("attribution" = 'unidentified') = ("actor_id" IS NULL)
			AND ("attribution" <> 'crm_sender' OR "sent_via" = 'crm')
			AND ("attribution" <> 'claimed' OR "claimed_by_user_id" = "actor_id")
		)
	),
	CONSTRAINT "whatsapp_events_call_direction_ck" CHECK ("kind" <> 'call_outgoing' OR "direction" = 'outbound'),
	CONSTRAINT "whatsapp_events_e164_ck" CHECK ("contact_e164" IS NULL OR "contact_e164" ~ '^\+[1-9][0-9]{6,14}$'),
	CONSTRAINT "whatsapp_events_media_bytes_ck" CHECK ("media_bytes" IS NULL OR "media_bytes" <= 26214400)
);--> statement-breakpoint
CREATE INDEX "whatsapp_events_person_idx" ON "whatsapp_events" ("person_id", "occurred_at");--> statement-breakpoint
CREATE INDEX "whatsapp_events_deals_idx" ON "whatsapp_events" USING gin ("deal_ids");--> statement-breakpoint
CREATE INDEX "whatsapp_events_unmatched_idx" ON "whatsapp_events" ("contact_jid") WHERE "match_status" <> 'matched';
--> statement-breakpoint
CREATE INDEX "whatsapp_events_unattributed_idx" ON "whatsapp_events" ("occurred_at") WHERE "attribution" = 'unidentified';
