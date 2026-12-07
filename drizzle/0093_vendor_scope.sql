CREATE FUNCTION "wd_user_scope"(uid uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  found_scope text;
BEGIN
  IF uid IS NULL THEN
    RETURN 'all';
  END IF;
  SELECT CASE WHEN u.is_admin THEN 'all' ELSE COALESCE(ps.record_scope::text, 'buyer') END
    INTO found_scope
    FROM users u LEFT JOIN permission_sets ps ON ps.id = u.permission_set_id
    WHERE u.id = uid;
  RETURN COALESCE(found_scope, 'none');
END
$$;--> statement-breakpoint
CREATE FUNCTION "wd_actor_scope"() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT wd_user_scope(wd_current_actor_id())
$$;--> statement-breakpoint
CREATE FUNCTION "wd_vendor_activity_row"(p_deal uuid, p_lead uuid, p_person uuid, p_org uuid, p_owner uuid, p_assignee uuid, p_user uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_lead IS NOT NULL THEN
    RETURN false;
  END IF;
  IF p_deal IS NULL AND p_person IS NULL AND p_org IS NULL THEN
    RETURN p_user IS NOT NULL AND (p_owner = p_user OR p_assignee = p_user);
  END IF;
  RETURN (p_deal IS NULL OR EXISTS (SELECT 1 FROM deals d JOIN pipelines p ON p.id = d.pipeline_id WHERE d.id = p_deal AND p.record_type = 'vendor'))
     AND (p_person IS NULL OR EXISTS (SELECT 1 FROM persons x WHERE x.id = p_person AND x.record_type = 'vendor'))
     AND (p_org IS NULL OR EXISTS (SELECT 1 FROM organizations o WHERE o.id = p_org AND o.record_type = 'vendor'));
END
$$;--> statement-breakpoint
CREATE FUNCTION "wd_vendor_entity_for"(kind text, eid uuid, p_user uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF eid IS NULL THEN
    RETURN false;
  END IF;
  CASE kind
    WHEN 'organization' THEN
      RETURN EXISTS (SELECT 1 FROM organizations o WHERE o.id = eid AND o.record_type = 'vendor');
    WHEN 'person' THEN
      RETURN EXISTS (SELECT 1 FROM persons x WHERE x.id = eid AND x.record_type = 'vendor');
    WHEN 'pipeline' THEN
      RETURN EXISTS (SELECT 1 FROM pipelines p WHERE p.id = eid AND p.record_type = 'vendor');
    WHEN 'deal' THEN
      RETURN EXISTS (SELECT 1 FROM deals d JOIN pipelines p ON p.id = d.pipeline_id WHERE d.id = eid AND p.record_type = 'vendor');
    WHEN 'activity' THEN
      RETURN EXISTS (
        SELECT 1 FROM activities a WHERE a.id = eid
          AND wd_vendor_activity_row(a.deal_id, a.lead_id, a.person_id, a.org_id, a.owner_id, a.assignee_id, p_user)
      );
    WHEN 'note' THEN
      RETURN EXISTS (SELECT 1 FROM notes n WHERE n.id = eid AND wd_vendor_entity_for(n.entity_type::text, n.entity_id, p_user));
    WHEN 'comment' THEN
      RETURN EXISTS (SELECT 1 FROM comments c WHERE c.id = eid AND wd_vendor_entity_for('note', c.note_id, p_user));
    ELSE
      RETURN false;
  END CASE;
END
$$;--> statement-breakpoint
CREATE FUNCTION "wd_vendor_entity"(kind text, eid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT wd_vendor_entity_for(kind, eid, wd_current_actor_id())
$$;--> statement-breakpoint
CREATE FUNCTION "wd_activity_touches_vendor"(p_deal uuid, p_person uuid, p_org uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (p_deal IS NOT NULL AND EXISTS (SELECT 1 FROM deals d JOIN pipelines p ON p.id = d.pipeline_id WHERE d.id = p_deal AND p.record_type = 'vendor'))
      OR (p_person IS NOT NULL AND EXISTS (SELECT 1 FROM persons x WHERE x.id = p_person AND x.record_type = 'vendor'))
      OR (p_org IS NOT NULL AND EXISTS (SELECT 1 FROM organizations o WHERE o.id = p_org AND o.record_type = 'vendor'))
$$;--> statement-breakpoint
CREATE FUNCTION "wd_buyer_entity_for"(kind text, eid uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF eid IS NULL THEN
    RETURN true;
  END IF;
  CASE kind
    WHEN 'organization', 'person', 'pipeline', 'deal' THEN
      RETURN NOT wd_vendor_entity_for(kind, eid, NULL);
    WHEN 'activity' THEN
      RETURN NOT EXISTS (SELECT 1 FROM activities a WHERE a.id = eid AND wd_activity_touches_vendor(a.deal_id, a.person_id, a.org_id));
    WHEN 'note' THEN
      RETURN NOT EXISTS (SELECT 1 FROM notes n WHERE n.id = eid AND NOT wd_buyer_entity_for(n.entity_type::text, n.entity_id));
    WHEN 'comment' THEN
      RETURN NOT EXISTS (SELECT 1 FROM comments c WHERE c.id = eid AND NOT wd_buyer_entity_for('note', c.note_id));
    ELSE
      RETURN true;
  END CASE;
END
$$;--> statement-breakpoint
CREATE FUNCTION "wd_entity_visible_for"(scope text, kind text, eid uuid, p_user uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE scope
    WHEN 'all' THEN true
    WHEN 'vendor' THEN wd_vendor_entity_for(kind, eid, p_user)
    WHEN 'buyer' THEN wd_buyer_entity_for(kind, eid)
    ELSE false
  END
$$;--> statement-breakpoint
CREATE FUNCTION "wd_entity_visible"(kind text, eid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT wd_entity_visible_for(wd_actor_scope(), kind, eid, wd_current_actor_id())
$$;--> statement-breakpoint
CREATE FUNCTION "wd_side_visible"(record_type text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE wd_actor_scope()
    WHEN 'all' THEN true
    WHEN 'vendor' THEN record_type = 'vendor'
    WHEN 'buyer' THEN record_type <> 'vendor'
    ELSE false
  END
$$;--> statement-breakpoint
CREATE FUNCTION "wd_activity_visible"(p_deal uuid, p_lead uuid, p_person uuid, p_org uuid, p_owner uuid, p_assignee uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE wd_actor_scope()
    WHEN 'all' THEN true
    WHEN 'vendor' THEN wd_vendor_activity_row(p_deal, p_lead, p_person, p_org, p_owner, p_assignee, wd_current_actor_id())
    WHEN 'buyer' THEN NOT wd_activity_touches_vendor(p_deal, p_person, p_org)
    ELSE false
  END
$$;--> statement-breakpoint
ALTER TABLE "organizations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "organizations" USING (wd_side_visible(record_type::text)) WITH CHECK (wd_side_visible(record_type::text));--> statement-breakpoint
ALTER TABLE "persons" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "persons" USING (wd_side_visible(record_type::text)) WITH CHECK (wd_side_visible(record_type::text));--> statement-breakpoint
ALTER TABLE "pipelines" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "pipelines" USING (wd_side_visible(record_type::text)) WITH CHECK (wd_side_visible(record_type::text));--> statement-breakpoint
ALTER TABLE "stages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "stages" USING ((wd_entity_visible('pipeline', pipeline_id))) WITH CHECK ((wd_entity_visible('pipeline', pipeline_id)));--> statement-breakpoint
ALTER TABLE "deals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "deals" USING ((wd_entity_visible('pipeline', pipeline_id))) WITH CHECK ((wd_entity_visible('pipeline', pipeline_id)));--> statement-breakpoint
ALTER TABLE "activities" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "activities" USING (wd_activity_visible(deal_id, lead_id, person_id, org_id, owner_id, assignee_id)) WITH CHECK (wd_activity_visible(deal_id, lead_id, person_id, org_id, owner_id, assignee_id));--> statement-breakpoint
ALTER TABLE "activity_guests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "activity_guests" USING ((wd_entity_visible('activity', activity_id) AND (person_id IS NULL OR wd_entity_visible('person', person_id)))) WITH CHECK ((wd_entity_visible('activity', activity_id) AND (person_id IS NULL OR wd_entity_visible('person', person_id))));--> statement-breakpoint
ALTER TABLE "activity_participants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "activity_participants" USING ((wd_entity_visible('activity', activity_id))) WITH CHECK ((wd_entity_visible('activity', activity_id)));--> statement-breakpoint
ALTER TABLE "change_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "change_logs" USING ((wd_entity_visible(entity_type::text, entity_id))) WITH CHECK ((wd_entity_visible(entity_type::text, entity_id)));--> statement-breakpoint
ALTER TABLE "notes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "notes" USING ((wd_entity_visible(entity_type::text, entity_id))) WITH CHECK ((wd_entity_visible(entity_type::text, entity_id)));--> statement-breakpoint
ALTER TABLE "files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "files" USING ((wd_entity_visible(entity_type::text, entity_id))) WITH CHECK ((wd_entity_visible(entity_type::text, entity_id)));--> statement-breakpoint
ALTER TABLE "contact_followers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "contact_followers" USING ((wd_entity_visible(entity_type::text, entity_id))) WITH CHECK ((wd_entity_visible(entity_type::text, entity_id)));--> statement-breakpoint
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "notifications" USING (entity_id IS NULL OR wd_entity_visible(entity_type::text, entity_id)) WITH CHECK (entity_id IS NULL OR wd_entity_visible(entity_type::text, entity_id));--> statement-breakpoint
ALTER TABLE "comments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "comments" USING ((wd_entity_visible('note', note_id))) WITH CHECK ((wd_entity_visible('note', note_id)));--> statement-breakpoint
ALTER TABLE "mentions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "mentions" USING ((wd_entity_visible(source::text, source_id))) WITH CHECK ((wd_entity_visible(source::text, source_id)));--> statement-breakpoint
ALTER TABLE "deal_followers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "deal_followers" USING ((wd_entity_visible('deal', deal_id))) WITH CHECK ((wd_entity_visible('deal', deal_id)));--> statement-breakpoint
ALTER TABLE "deal_labels" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "deal_labels" USING ((wd_entity_visible('deal', deal_id))) WITH CHECK ((wd_entity_visible('deal', deal_id)));--> statement-breakpoint
ALTER TABLE "deal_participants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "deal_participants" USING ((wd_entity_visible('deal', deal_id) AND wd_entity_visible('person', person_id))) WITH CHECK ((wd_entity_visible('deal', deal_id) AND wd_entity_visible('person', person_id)));--> statement-breakpoint
ALTER TABLE "person_labels" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "person_labels" USING ((wd_entity_visible('person', person_id))) WITH CHECK ((wd_entity_visible('person', person_id)));--> statement-breakpoint
ALTER TABLE "person_phone_index" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "person_phone_index" USING ((wd_entity_visible('person', person_id))) WITH CHECK ((wd_entity_visible('person', person_id)));--> statement-breakpoint
ALTER TABLE "org_labels" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "org_labels" USING ((wd_entity_visible('organization', org_id))) WITH CHECK ((wd_entity_visible('organization', org_id)));--> statement-breakpoint
ALTER TABLE "organization_relations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "organization_relations" USING ((wd_entity_visible('organization', source_org_id) AND wd_entity_visible('organization', target_org_id))) WITH CHECK ((wd_entity_visible('organization', source_org_id) AND wd_entity_visible('organization', target_org_id)));--> statement-breakpoint
ALTER TABLE "whatsapp_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "whatsapp_events" USING ((wd_entity_visible('person', person_id))) WITH CHECK ((wd_entity_visible('person', person_id)));--> statement-breakpoint
ALTER TABLE "leads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "leads" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "lead_labels" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "lead_labels" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "email_account_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "email_account_members" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "email_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "email_accounts" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "email_drafts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "email_drafts" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "email_message_attachments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "email_message_attachments" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "email_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "email_messages" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "email_send_attempts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "email_send_attempts" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "email_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "email_templates" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "email_thread_reads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "email_thread_reads" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "email_threads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "email_threads" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "email_tracking_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "email_tracking_events" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "email_tracking_tokens" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "email_tracking_tokens" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "email_oauth_intents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "email_oauth_intents" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "signatures" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "signatures" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "intercom_contacts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "intercom_contacts" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "intercom_conversation_contacts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "intercom_conversation_contacts" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "intercom_conversation_parts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "intercom_conversation_parts" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "intercom_conversations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "intercom_conversations" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "intercom_search_backfill" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "intercom_search_backfill" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "intercom_sync_state" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "intercom_sync_state" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "deal_intercom_search" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "deal_intercom_search" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "brevo_campaigns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "brevo_campaigns" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "brevo_contact_campaigns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "brevo_contact_campaigns" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "brevo_tracked_emails" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "brevo_tracked_emails" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "x_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "x_accounts" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "x_account_chat_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "x_account_chat_keys" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "x_account_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "x_account_members" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "x_conversations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "x_conversations" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "x_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "x_messages" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "x_oauth_intents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "x_oauth_intents" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "enrichment_field_mappings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "enrichment_field_mappings" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "enrichment_providers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "enrichment_providers" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "enrichment_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "enrichment_runs" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "enrichment_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "enrichment_settings" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "prospect_reveals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "prospect_reveals" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "import_batches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "import_batches" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "import_external_ids" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "import_external_ids" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "import_rows" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "import_rows" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "goals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "goals" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "audit_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "audit_events" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "whatsapp_device_owners" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_scope" ON "whatsapp_device_owners" USING ((SELECT wd_actor_scope()) IN ('all', 'buyer')) WITH CHECK ((SELECT wd_actor_scope()) IN ('all', 'buyer'));--> statement-breakpoint
ALTER TABLE "record_access_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "wd_record_access_read" ON "record_access_log" FOR SELECT USING ((SELECT wd_actor_scope()) = 'all');--> statement-breakpoint
CREATE POLICY "wd_record_access_write" ON "record_access_log" FOR INSERT WITH CHECK (actor_id IS NOT DISTINCT FROM wd_current_actor_id());--> statement-breakpoint
CREATE FUNCTION "wd_default_vendor_record_type"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.record_type = 'unclassified' THEN
    CASE wd_actor_scope()
      WHEN 'vendor' THEN NEW.record_type := 'vendor';
      WHEN 'buyer' THEN NEW.record_type := 'buyer';
      ELSE NULL;
    END CASE;
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER "organizations_default_vendor_type" BEFORE INSERT ON "organizations" FOR EACH ROW EXECUTE FUNCTION "wd_default_vendor_record_type"();--> statement-breakpoint
CREATE TRIGGER "persons_default_vendor_type" BEFORE INSERT ON "persons" FOR EACH ROW EXECUTE FUNCTION "wd_default_vendor_record_type"();--> statement-breakpoint
CREATE FUNCTION "wd_apply_vendor_deal_rules"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  is_vendor boolean;
  close_status text;
BEGIN
  SELECT p.record_type = 'vendor' INTO is_vendor FROM pipelines p WHERE p.id = NEW.pipeline_id;
  IF NOT COALESCE(is_vendor, false) THEN
    RETURN NEW;
  END IF;
  IF NEW.value IS NOT NULL THEN
    RAISE EXCEPTION 'E_DEAL_019: vendor onboarding deals carry no value' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.org_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM organizations o WHERE o.id = NEW.org_id AND o.record_type = 'vendor') THEN
    RAISE EXCEPTION 'E_DEAL_020: vendor onboarding deals link only vendor organizations and persons' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.person_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM persons x WHERE x.id = NEW.person_id AND x.record_type = 'vendor') THEN
    RAISE EXCEPTION 'E_DEAL_020: vendor onboarding deals link only vendor organizations and persons' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' OR NEW.stage_id IS DISTINCT FROM OLD.stage_id THEN
    SELECT s.closes_as::text INTO close_status FROM stages s WHERE s.id = NEW.stage_id;
    IF close_status IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.status::text IS DISTINCT FROM close_status) THEN
      IF wd_current_actor_type() = 'ai_agent' THEN
        RAISE EXCEPTION 'E_DEAL_018: AI agents cannot mark a deal won or lost' USING ERRCODE = 'insufficient_privilege';
      END IF;
      NEW.status := close_status::deal_status;
      IF close_status = 'won' THEN
        NEW.won_time := now();
        NEW.lost_time := NULL;
      ELSE
        NEW.lost_time := now();
        NEW.won_time := NULL;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER "deals_a_vendor_rules" BEFORE INSERT OR UPDATE ON "deals" FOR EACH ROW EXECUTE FUNCTION "wd_apply_vendor_deal_rules"();--> statement-breakpoint
CREATE FUNCTION "wd_scope_notification"() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.entity_id IS NOT NULL AND NOT wd_entity_visible_for(wd_user_scope(NEW.user_id), NEW.entity_type::text, NEW.entity_id, NEW.user_id) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER "notifications_scope_recipient" BEFORE INSERT ON "notifications" FOR EACH ROW EXECUTE FUNCTION "wd_scope_notification"();
