ALTER TABLE "calendar_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "calendar_accounts" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "calendar_event_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "calendar_event_links" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));
