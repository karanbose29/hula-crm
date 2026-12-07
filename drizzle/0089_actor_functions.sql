CREATE FUNCTION "wd_current_actor_id"() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.actor_id', true), '')::uuid
$$;--> statement-breakpoint
CREATE FUNCTION "wd_current_via_client"() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.via_client_id', true), '')
$$;--> statement-breakpoint
CREATE FUNCTION "wd_current_actor_type"() RETURNS text LANGUAGE plpgsql STABLE AS $$
DECLARE
  found_type text;
BEGIN
  IF wd_current_actor_id() IS NULL THEN
    RETURN 'system';
  END IF;
  SELECT u.actor_type::text INTO found_type FROM users u WHERE u.id = wd_current_actor_id();
  RETURN COALESCE(found_type, 'system');
END
$$;--> statement-breakpoint
CREATE FUNCTION "wd_current_actor_label"() RETURNS text LANGUAGE plpgsql STABLE AS $$
DECLARE
  found_label text;
BEGIN
  IF wd_current_actor_id() IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT COALESCE(u.actor_label, u.name) INTO found_label FROM users u WHERE u.id = wd_current_actor_id();
  RETURN found_label;
END
$$;
