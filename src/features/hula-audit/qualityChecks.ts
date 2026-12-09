import { type SQL, sql } from "drizzle-orm";

export const LONG_DEAL_TITLE_CHARS = 60;

const liveOrgs = sql`organizations where deleted_at is null`;
const livePersons = sql`persons where deleted_at is null`;
const liveDeals = sql`deals where deleted_at is null`;
const badSpacing = (col: string) =>
  sql.raw(`(${col} <> btrim(${col}) or ${col} ~ '[[:space:]]{2,}')`);

export const QUALITY_CHECKS: Record<string, Record<string, SQL>> = {
  totals: {
    organizations: sql`select count(*) from ${liveOrgs}`,
    persons: sql`select count(*) from ${livePersons}`,
    deals: sql`select count(*) from ${liveDeals}`,
    dealsArchived: sql`select count(*) from ${liveDeals} and archived_at is not null`,
    notes: sql`select count(*) from notes where deleted_at is null`,
    activities: sql`select count(*) from activities where deleted_at is null`,
    files: sql`select count(*) from files`,
    stageHistoryRows: sql`select count(*) from change_logs where entity_type = 'deal' and field = 'stage'`,
  },
  dealStatus: {
    open: sql`select count(*) from ${liveDeals} and status = 'open'`,
    won: sql`select count(*) from ${liveDeals} and status = 'won'`,
    lost: sql`select count(*) from ${liveDeals} and status = 'lost'`,
    wonWithoutWonTime: sql`select count(*) from ${liveDeals} and status = 'won' and won_time is null`,
    lostWithoutLostTime: sql`select count(*) from ${liveDeals} and status = 'lost' and lost_time is null`,
    lostWithoutReason: sql`select count(*) from ${liveDeals} and status = 'lost' and lost_reason is null and lost_reason_id is null`,
    withoutValue: sql`select count(*) from ${liveDeals} and value is null`,
    withLegacyCurrency: sql`select count(*) from ${liveDeals} and legacy_currency_value is not null`,
  },
  organizations: {
    withoutDomain: sql`select count(*) from ${liveOrgs} and coalesce(btrim(domain), '') = ''`,
    nameSpacingIssues: sql`select count(*) from ${liveOrgs} and ${badSpacing("name")}`,
    duplicateNameGroups: sql`select count(*) from (select lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g')) k from ${liveOrgs} group by 1 having count(*) > 1) g`,
    recordsInDuplicateNameGroups: sql`select coalesce(sum(n), 0) from (select count(*) n from ${liveOrgs} group by lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g')) having count(*) > 1) g`,
    sharedDomainGroups: sql`select count(*) from (select lower(btrim(domain)) from ${liveOrgs} and coalesce(btrim(domain), '') <> '' group by 1 having count(*) > 1) g`,
  },
  persons: {
    withoutEmail: sql`select count(*) from ${livePersons} and primary_email is null and jsonb_array_length(emails) = 0`,
    withoutPhone: sql`select count(*) from ${livePersons} and jsonb_array_length(phones) = 0`,
    withoutOrganization: sql`select count(*) from ${livePersons} and org_id is null`,
    nameSpacingIssues: sql`select count(*) from ${livePersons} and ${badSpacing("name")}`,
    duplicatePrimaryEmailGroups: sql`select count(*) from (select lower(primary_email::text) from ${livePersons} and primary_email is not null group by 1 having count(*) > 1) g`,
    duplicateNameSameOrgGroups: sql`select count(*) from (select org_id, lower(btrim(name)) from ${livePersons} and org_id is not null group by 1, 2 having count(*) > 1) g`,
    emailSuppressedInBrevo: sql`select count(distinct p.id) from persons p join brevo_contact_campaigns b on b.email = lower(btrim(p.primary_email::text)) where p.deleted_at is null and (b.unsubscribed_at is not null or b.hard_bounced_at is not null or b.complained_at is not null)`,
  },
  deals: {
    withoutOrgOrPerson: sql`select count(*) from ${liveDeals} and org_id is null and person_id is null`,
    longTitles: sql`select count(*) from ${liveDeals} and length(title) > ${LONG_DEAL_TITLE_CHARS}`,
    titleSpacingIssues: sql`select count(*) from ${liveDeals} and ${badSpacing("title")}`,
    withoutImportSource: sql`select count(*) from deals d where d.deleted_at is null and not exists (select 1 from import_external_ids x where x.entity = 'deal' and x.local_id = d.id)`,
    withStageHistory: sql`select count(distinct entity_id) from change_logs where entity_type = 'deal' and field = 'stage'`,
  },
  orphans: {
    dealsWithMissingOrg: sql`select count(*) from deals d where d.deleted_at is null and d.org_id is not null and not exists (select 1 from organizations o where o.id = d.org_id and o.deleted_at is null)`,
    dealsWithMissingPerson: sql`select count(*) from deals d where d.deleted_at is null and d.person_id is not null and not exists (select 1 from persons p where p.id = d.person_id and p.deleted_at is null)`,
    personsWithMissingOrg: sql`select count(*) from persons p where p.deleted_at is null and p.org_id is not null and not exists (select 1 from organizations o where o.id = p.org_id and o.deleted_at is null)`,
    notesWithMissingParent: sql`select count(*) from notes n where n.deleted_at is null and not exists (select 1 from deals x where n.entity_type = 'deal' and x.id = n.entity_id and x.deleted_at is null union all select 1 from persons x where n.entity_type = 'person' and x.id = n.entity_id and x.deleted_at is null union all select 1 from organizations x where n.entity_type = 'organization' and x.id = n.entity_id and x.deleted_at is null union all select 1 from leads x where n.entity_type = 'lead' and x.id = n.entity_id)`,
    emailThreadsWithMissingDeal: sql`select count(*) from email_threads t where t.deal_id is not null and not exists (select 1 from deals d where d.id = t.deal_id and d.deleted_at is null)`,
    importIdsPointingNowhere: sql`select count(*) from import_external_ids x where x.entity in ('deal', 'person', 'organization') and not exists (select 1 from deals d where x.entity = 'deal' and d.id = x.local_id union all select 1 from persons p where x.entity = 'person' and p.id = x.local_id union all select 1 from organizations o where x.entity = 'organization' and o.id = x.local_id)`,
  },
  labels: {
    defined: sql`select count(*) from labels`,
    unused: sql`select count(*) from labels l where not exists (select 1 from deal_labels j where j.label_id = l.id) and not exists (select 1 from person_labels j where j.label_id = l.id) and not exists (select 1 from org_labels j where j.label_id = l.id) and not exists (select 1 from lead_labels j where j.label_id = l.id)`,
    nearDuplicateGroups: sql`select count(*) from (select target, lower(regexp_replace(name, '[^a-zA-Z0-9]+', '', 'g')) from labels group by 1, 2 having count(*) > 1) g`,
    longNames: sql`select count(*) from labels where length(name) > 30`,
    dealLabelArrayNotInTable: sql`select count(*) from (select distinct unnest(labels) n from ${liveDeals}) u where not exists (select 1 from labels l where l.target = 'deal' and l.name = u.n)`,
  },
  email: {
    accounts: sql`select count(*) from email_accounts`,
    threads: sql`select count(*) from email_threads`,
    threadsLinkedToDeal: sql`select count(*) from email_threads where deal_id is not null`,
    threadsLinkedToPerson: sql`select count(*) from email_threads where person_id is not null`,
    messages: sql`select count(*) from email_messages`,
    whatsappEvents: sql`select count(*) from whatsapp_events`,
  },
};

export const EMAIL_RANGE = sql`select min(last_message_at)::date::text as first, max(last_message_at)::date::text as last from email_threads`;
