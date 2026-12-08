CREATE FUNCTION "wd_phone_e164"(raw text) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  v text;
BEGIN
  IF raw IS NULL THEN
    RETURN NULL;
  END IF;
  v := regexp_replace(raw, '[^0-9+]', '', 'g');
  IF v LIKE '00%' THEN
    v := '+' || substr(v, 3);
  END IF;
  IF v ~ '^\+[1-9][0-9]{6,14}$' THEN
    RETURN v;
  END IF;
  RETURN NULL;
END
$$;--> statement-breakpoint
CREATE FUNCTION "wd_person_phone_points"(phones jsonb) RETURNS TABLE(e164 text, source_value text) LANGUAGE sql IMMUTABLE AS $$
  SELECT DISTINCT ON (wd_phone_e164(p ->> 'value')) wd_phone_e164(p ->> 'value'), p ->> 'value'
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(phones) = 'array' THEN phones ELSE '[]'::jsonb END) AS p
  WHERE wd_phone_e164(p ->> 'value') IS NOT NULL
$$;--> statement-breakpoint
CREATE FUNCTION "wd_sync_person_phone_index"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM person_phone_index i
   WHERE i.person_id = NEW.id
     AND i.e164 NOT IN (SELECT x.e164 FROM wd_person_phone_points(NEW.phones) x);
  INSERT INTO person_phone_index (person_id, e164, source_value)
  SELECT NEW.id, x.e164, x.source_value FROM wd_person_phone_points(NEW.phones) x
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END
$$;--> statement-breakpoint
CREATE TRIGGER "persons_sync_phone_index" AFTER INSERT OR UPDATE OF "phones" ON "persons"
  FOR EACH ROW EXECUTE FUNCTION "wd_sync_person_phone_index"();--> statement-breakpoint
INSERT INTO person_phone_index (person_id, e164, source_value)
SELECT p.id, x.e164, x.source_value FROM persons p CROSS JOIN LATERAL wd_person_phone_points(p.phones) x
ON CONFLICT DO NOTHING;
