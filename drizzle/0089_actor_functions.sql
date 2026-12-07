CREATE FUNCTION "wd_current_actor_type"() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('app.actor_type', true), ''), 'system')
$$;--> statement-breakpoint
CREATE FUNCTION "wd_current_actor_id"() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.actor_id', true), '')::uuid
$$;--> statement-breakpoint
CREATE FUNCTION "wd_current_actor_label"() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.actor_label', true), '')
$$;--> statement-breakpoint
CREATE FUNCTION "wd_current_via_client"() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.via_client_id', true), '')
$$;
