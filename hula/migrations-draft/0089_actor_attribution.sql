CREATE TYPE "actor_type" AS ENUM ('human', 'ai_agent', 'system');--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "actor_type" "actor_type" DEFAULT 'human' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "actor_label" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_agent_label_ck" CHECK ("actor_type" <> 'ai_agent' OR "actor_label" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "oauth_clients" ADD COLUMN "agent_user_id" uuid REFERENCES "users"("id");--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_clients_agent_user_uq" ON "oauth_clients" ("agent_user_id") WHERE "agent_user_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "oauth_access_tokens" ADD COLUMN "approved_by_user_id" uuid REFERENCES "users"("id");--> statement-breakpoint
CREATE FUNCTION "wd_current_actor_type"() RETURNS "actor_type" LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('app.actor_type', true), ''), 'system')::"actor_type"
$$;--> statement-breakpoint
CREATE FUNCTION "wd_current_actor_id"() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.actor_id', true), '')::uuid
$$;--> statement-breakpoint
CREATE FUNCTION "wd_current_actor_label"() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.actor_label', true), '')
$$;--> statement-breakpoint
CREATE FUNCTION "wd_current_via_client"() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.via_client_id', true), '')
$$;--> statement-breakpoint
ALTER TABLE "change_logs" ADD COLUMN "actor_type" "actor_type" DEFAULT "wd_current_actor_type"() NOT NULL;--> statement-breakpoint
ALTER TABLE "change_logs" ADD COLUMN "actor_label" text DEFAULT "wd_current_actor_label"();--> statement-breakpoint
ALTER TABLE "change_logs" ADD COLUMN "via_client_id" text DEFAULT "wd_current_via_client"();--> statement-breakpoint
CREATE INDEX "change_logs_actor_type_idx" ON "change_logs" ("actor_type", "created_at");--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "actor_type" "actor_type" DEFAULT "wd_current_actor_type"() NOT NULL;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "actor_label" text DEFAULT "wd_current_actor_label"();--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "via_client_id" text DEFAULT "wd_current_via_client"();--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "actor_type" "actor_type" DEFAULT "wd_current_actor_type"() NOT NULL;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "actor_id" uuid DEFAULT "wd_current_actor_id"() REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "actor_label" text DEFAULT "wd_current_actor_label"();--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "via_client_id" text DEFAULT "wd_current_via_client"();--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "created_by_actor_type" "actor_type" DEFAULT "wd_current_actor_type"() NOT NULL;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "created_by_actor_id" uuid DEFAULT "wd_current_actor_id"() REFERENCES "users"("id");--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "created_by_actor_label" text DEFAULT "wd_current_actor_label"();--> statement-breakpoint
CREATE VIEW "actor_audit_v" AS
  SELECT 'change_log'::text AS "source", c."id", c."entity_type", c."entity_id", c."field" AS "detail",
         c."actor_type", c."actor_id", COALESCE(c."actor_label", u."name") AS "actor_label", c."via_client_id", c."created_at"
  FROM "change_logs" c LEFT JOIN "users" u ON u."id" = c."actor_id"
  UNION ALL
  SELECT 'note', n."id", n."entity_type", n."entity_id", NULL,
         n."actor_type", n."author_id", COALESCE(n."actor_label", u."name"), n."via_client_id", n."created_at"
  FROM "notes" n LEFT JOIN "users" u ON u."id" = n."author_id"
  UNION ALL
  SELECT 'activity', a."id", 'activity', a."id", a."subject",
         a."actor_type", a."actor_id", COALESCE(a."actor_label", u."name"), a."via_client_id", a."created_at"
  FROM "activities" a LEFT JOIN "users" u ON u."id" = a."actor_id";
