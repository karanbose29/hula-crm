CREATE TYPE "public"."calendar_account_status" AS ENUM('connected', 'error', 'disconnected');--> statement-breakpoint
CREATE TABLE "calendar_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"email_address" "citext" NOT NULL,
	"refresh_token_enc" "bytea",
	"scopes" jsonb DEFAULT '[]' NOT NULL,
	"status" "calendar_account_status" DEFAULT 'connected' NOT NULL,
	"last_sync_at" timestamp with time zone,
	"last_full_sync_at" timestamp with time zone,
	"updated_cursor" timestamp with time zone,
	"last_error_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calendar_accounts_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "calendar_event_links" (
	"activity_id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"google_event_id" text NOT NULL,
	"google_updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "calendar_event_links_account_event_uq" UNIQUE("account_id","google_event_id")
);
--> statement-breakpoint
ALTER TABLE "calendar_accounts" ADD CONSTRAINT "calendar_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_event_links" ADD CONSTRAINT "calendar_event_links_activity_id_activities_id_fk" FOREIGN KEY ("activity_id") REFERENCES "public"."activities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_event_links" ADD CONSTRAINT "calendar_event_links_account_id_calendar_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."calendar_accounts"("id") ON DELETE cascade ON UPDATE no action;