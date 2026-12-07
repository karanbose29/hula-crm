ALTER TABLE "deals" ADD COLUMN "legacy_currency_value" jsonb;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_legacy_currency_value_ck" CHECK (
  "legacy_currency_value" IS NULL OR (
    jsonb_typeof("legacy_currency_value") = 'object'
    AND "legacy_currency_value" ? 'amount'
    AND "legacy_currency_value" ? 'currency'
    AND "legacy_currency_value" ? 'fx_rate_to_usd'
    AND "legacy_currency_value" ? 'fx_rate_date'
    AND "legacy_currency_value" ? 'fx_source'
  )
);--> statement-breakpoint
CREATE INDEX "deals_legacy_currency_idx" ON "deals" (("legacy_currency_value"->>'currency')) WHERE "legacy_currency_value" IS NOT NULL;--> statement-breakpoint
CREATE TABLE "source_record_mappings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity" text NOT NULL,
	"local_id" uuid NOT NULL,
	"source_system" text NOT NULL,
	"source_record_id" text NOT NULL,
	"canonical_key" text NOT NULL,
	"merged_from" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "source_record_mappings_system_ck" CHECK ("source_system" IN ('pipedrive', 'zoho_bigin')),
	CONSTRAINT "source_record_mappings_uq" UNIQUE ("source_system", "entity", "source_record_id")
);--> statement-breakpoint
CREATE INDEX "source_record_mappings_local_idx" ON "source_record_mappings" ("entity", "local_id");--> statement-breakpoint
CREATE INDEX "source_record_mappings_canonical_idx" ON "source_record_mappings" ("entity", "canonical_key");
