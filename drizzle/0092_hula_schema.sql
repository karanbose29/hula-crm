CREATE TYPE "public"."pipeline_record_type" AS ENUM('buyer', 'vendor');--> statement-breakpoint
CREATE TYPE "public"."record_access_action" AS ENUM('view', 'list', 'export');--> statement-breakpoint
CREATE TYPE "public"."record_scope" AS ENUM('all', 'buyer', 'vendor');--> statement-breakpoint
CREATE TYPE "public"."record_type" AS ENUM('buyer', 'vendor', 'other', 'unclassified');--> statement-breakpoint
CREATE TYPE "public"."stage_close_status" AS ENUM('won', 'lost');--> statement-breakpoint
CREATE TABLE "record_access_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_type" "actor_type" DEFAULT wd_current_actor_type()::actor_type NOT NULL,
	"actor_id" uuid DEFAULT wd_current_actor_id(),
	"actor_label" text DEFAULT wd_current_actor_label(),
	"via_client_id" text DEFAULT wd_current_via_client(),
	"entity_type" text NOT NULL,
	"entity_id" uuid,
	"action" "record_access_action" NOT NULL,
	"result_count" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "permission_sets" ADD COLUMN "record_scope" "record_scope" DEFAULT 'buyer' NOT NULL;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "record_type" "record_type" DEFAULT 'unclassified' NOT NULL;--> statement-breakpoint
ALTER TABLE "persons" ADD COLUMN "record_type" "record_type" DEFAULT 'unclassified' NOT NULL;--> statement-breakpoint
ALTER TABLE "pipelines" ADD COLUMN "record_type" "pipeline_record_type" DEFAULT 'buyer' NOT NULL;--> statement-breakpoint
ALTER TABLE "stages" ADD COLUMN "closes_as" "stage_close_status";--> statement-breakpoint
CREATE INDEX "record_access_log_entity_idx" ON "record_access_log" USING btree ("entity_type","entity_id","created_at");--> statement-breakpoint
CREATE INDEX "record_access_log_actor_idx" ON "record_access_log" USING btree ("actor_id","created_at");