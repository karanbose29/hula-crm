UPDATE "change_logs" c SET "actor_type" = u."actor_type", "actor_label" = COALESCE(u."actor_label", u."name")
  FROM "users" u WHERE c."actor_id" = u."id";--> statement-breakpoint
UPDATE "notes" n SET "actor_type" = u."actor_type", "actor_label" = COALESCE(u."actor_label", u."name")
  FROM "users" u WHERE n."author_id" = u."id";--> statement-breakpoint
CREATE FUNCTION "wd_block_agent_deal_close"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status IN ('won', 'lost')
     AND (TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status)
     AND wd_current_actor_type() = 'ai_agent' THEN
    RAISE EXCEPTION 'E_DEAL_018: AI agents cannot mark a deal won or lost' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER "deals_block_agent_close" BEFORE INSERT OR UPDATE OF "status" ON "deals"
  FOR EACH ROW EXECUTE FUNCTION "wd_block_agent_deal_close"();--> statement-breakpoint
CREATE VIEW "actor_audit_v" AS
  SELECT 'change_log'::text AS "source", c."id", c."entity_type", c."entity_id", c."field" AS "detail",
         c."actor_type", c."actor_id", c."actor_label", c."via_client_id", c."created_at"
  FROM "change_logs" c
  UNION ALL
  SELECT 'note', n."id", n."entity_type", n."entity_id", NULL,
         n."actor_type", n."author_id", n."actor_label", n."via_client_id", n."created_at"
  FROM "notes" n
  UNION ALL
  SELECT 'activity', a."id", 'activity', a."id", a."subject",
         a."actor_type", a."actor_id", a."actor_label", a."via_client_id", a."created_at"
  FROM "activities" a;
