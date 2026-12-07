CREATE TYPE "public"."actor_type" AS ENUM('human', 'ai_agent', 'system');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_attribution" AS ENUM('crm_sender', 'device_owner', 'claimed', 'unidentified');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_direction" AS ENUM('inbound', 'outbound');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_event_kind" AS ENUM('message', 'call_incoming', 'call_missed', 'call_rejected', 'call_outgoing');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_match_status" AS ENUM('matched', 'ambiguous', 'unmatched');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_sent_via" AS ENUM('phone', 'linked_device', 'crm');--> statement-breakpoint
CREATE TABLE "person_phone_index" (
	"person_id" uuid NOT NULL,
	"e164" text NOT NULL,
	"source_value" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "person_phone_index_pk" PRIMARY KEY("person_id","e164"),
	CONSTRAINT "person_phone_index_e164_ck" CHECK ("person_phone_index"."e164" ~ '^\+[1-9][0-9]{6,14}$')
);
--> statement-breakpoint
CREATE TABLE "whatsapp_device_owners" (
	"instance" text NOT NULL,
	"device_source" text NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_device_owners_pk" PRIMARY KEY("instance","device_source")
);
--> statement-breakpoint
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
	"person_id" uuid,
	"deal_ids" uuid[] DEFAULT '{}' NOT NULL,
	"match_status" "whatsapp_match_status" NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_type" "actor_type" NOT NULL,
	"actor_id" uuid,
	"actor_label" text NOT NULL,
	"sent_via" "whatsapp_sent_via",
	"device_source" text,
	"attribution" "whatsapp_attribution",
	"claimed_by_user_id" uuid,
	"claimed_at" timestamp with time zone,
	"raw_payload_sha256" text NOT NULL,
	CONSTRAINT "whatsapp_events_instance_external_uq" UNIQUE("instance","external_id","kind"),
	CONSTRAINT "whatsapp_events_inbound_ck" CHECK ("whatsapp_events"."direction" <> 'inbound' OR ("whatsapp_events"."actor_type" = 'system' AND "whatsapp_events"."actor_id" IS NULL AND "whatsapp_events"."actor_label" = 'WhatsApp inbound' AND "whatsapp_events"."sent_via" IS NULL AND "whatsapp_events"."attribution" IS NULL)),
	CONSTRAINT "whatsapp_events_outbound_ck" CHECK ("whatsapp_events"."direction" <> 'outbound' OR ("whatsapp_events"."sent_via" IS NOT NULL AND "whatsapp_events"."attribution" IS NOT NULL AND "whatsapp_events"."actor_type" IN ('human', 'ai_agent') AND ("whatsapp_events"."actor_type" <> 'ai_agent' OR ("whatsapp_events"."sent_via" = 'crm' AND "whatsapp_events"."attribution" = 'crm_sender')) AND (("whatsapp_events"."attribution" = 'unidentified') = ("whatsapp_events"."actor_id" IS NULL)) AND ("whatsapp_events"."attribution" <> 'crm_sender' OR "whatsapp_events"."sent_via" = 'crm') AND ("whatsapp_events"."attribution" <> 'claimed' OR "whatsapp_events"."claimed_by_user_id" = "whatsapp_events"."actor_id"))),
	CONSTRAINT "whatsapp_events_call_direction_ck" CHECK ("whatsapp_events"."kind" <> 'call_outgoing' OR "whatsapp_events"."direction" = 'outbound'),
	CONSTRAINT "whatsapp_events_e164_ck" CHECK ("whatsapp_events"."contact_e164" IS NULL OR "whatsapp_events"."contact_e164" ~ '^\+[1-9][0-9]{6,14}$'),
	CONSTRAINT "whatsapp_events_media_bytes_ck" CHECK ("whatsapp_events"."media_bytes" IS NULL OR "whatsapp_events"."media_bytes" <= 26214400)
);
--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "actor_type" "actor_type" DEFAULT wd_current_actor_type()::actor_type NOT NULL;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "actor_id" uuid DEFAULT wd_current_actor_id();--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "actor_label" text DEFAULT wd_current_actor_label();--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "via_client_id" text DEFAULT wd_current_via_client();--> statement-breakpoint
ALTER TABLE "change_logs" ADD COLUMN "actor_type" "actor_type" DEFAULT wd_current_actor_type()::actor_type NOT NULL;--> statement-breakpoint
ALTER TABLE "change_logs" ADD COLUMN "actor_label" text DEFAULT wd_current_actor_label();--> statement-breakpoint
ALTER TABLE "change_logs" ADD COLUMN "via_client_id" text DEFAULT wd_current_via_client();--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "legacy_currency_value" jsonb;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "created_by_actor_type" "actor_type" DEFAULT wd_current_actor_type()::actor_type NOT NULL;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "created_by_actor_id" uuid DEFAULT wd_current_actor_id();--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "created_by_actor_label" text DEFAULT wd_current_actor_label();--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "actor_type" "actor_type" DEFAULT 'human' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "actor_label" text;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "actor_type" "actor_type" DEFAULT wd_current_actor_type()::actor_type NOT NULL;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "actor_label" text DEFAULT wd_current_actor_label();--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "via_client_id" text DEFAULT wd_current_via_client();--> statement-breakpoint
ALTER TABLE "oauth_access_tokens" ADD COLUMN "approved_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "oauth_auth_codes" ADD COLUMN "approved_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "oauth_clients" ADD COLUMN "agent_user_id" uuid;--> statement-breakpoint
ALTER TABLE "oauth_refresh_tokens" ADD COLUMN "approved_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "person_phone_index" ADD CONSTRAINT "person_phone_index_person_id_persons_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."persons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_device_owners" ADD CONSTRAINT "whatsapp_device_owners_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_events" ADD CONSTRAINT "whatsapp_events_person_id_persons_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."persons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_events" ADD CONSTRAINT "whatsapp_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_events" ADD CONSTRAINT "whatsapp_events_claimed_by_user_id_users_id_fk" FOREIGN KEY ("claimed_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "person_phone_index_e164_idx" ON "person_phone_index" USING btree ("e164");--> statement-breakpoint
CREATE INDEX "whatsapp_events_person_idx" ON "whatsapp_events" USING btree ("person_id","occurred_at");--> statement-breakpoint
CREATE INDEX "whatsapp_events_deals_idx" ON "whatsapp_events" USING gin ("deal_ids");--> statement-breakpoint
CREATE INDEX "whatsapp_events_unmatched_idx" ON "whatsapp_events" USING btree ("contact_jid") WHERE "whatsapp_events"."match_status" <> 'matched';--> statement-breakpoint
CREATE INDEX "whatsapp_events_unattributed_idx" ON "whatsapp_events" USING btree ("occurred_at") WHERE "whatsapp_events"."attribution" = 'unidentified';--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_created_by_actor_id_users_id_fk" FOREIGN KEY ("created_by_actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_access_tokens" ADD CONSTRAINT "oauth_access_tokens_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_auth_codes" ADD CONSTRAINT "oauth_auth_codes_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_clients" ADD CONSTRAINT "oauth_clients_agent_user_id_users_id_fk" FOREIGN KEY ("agent_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_refresh_tokens" ADD CONSTRAINT "oauth_refresh_tokens_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "change_logs_actor_type_idx" ON "change_logs" USING btree ("actor_type","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_clients_agent_user_uq" ON "oauth_clients" USING btree ("agent_user_id") WHERE "oauth_clients"."agent_user_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_legacy_currency_value_ck" CHECK ("deals"."legacy_currency_value" IS NULL OR (jsonb_typeof("deals"."legacy_currency_value") = 'object' AND "deals"."legacy_currency_value" ?& array['amount', 'currency', 'fx_rate_to_usd', 'fx_rate_date', 'fx_source']));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_agent_label_ck" CHECK ("users"."actor_type" <> 'ai_agent' OR "users"."actor_label" IS NOT NULL);