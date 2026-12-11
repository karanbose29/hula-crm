import { sql } from "drizzle-orm";
import { FREE_MAIL_DOMAINS } from "@/constants/hulaPilot";
import type { Exec } from "@/features/hula-audit/pipelineData";
import { allocateSample } from "./allocate";

export interface SampleDeal {
  dealId: string;
  title: string;
  stage: string;
  stageOrder: number;
  status: string;
  orgId: string | null;
  orgName: string | null;
  orgDomain: string | null;
  orgIndustry: string | null;
  orgLinkedinUrl: string | null;
  orgCountry: string | null;
  contacts: number;
  contactsWithPhone: number;
  workEmailDomains: string[];
  hasValue: boolean;
  legacyCurrency: boolean;
  activities: number;
  lastActivityOn: string | null;
  whatsappEvents: number;
  flags: string[];
}

interface DetailRow {
  deal_id: string;
  title: string;
  stage: string;
  stage_order: number;
  status: string;
  org_id: string | null;
  org_name: string | null;
  org_domain: string | null;
  org_industry: string | null;
  org_linkedin_url: string | null;
  org_country: string | null;
  contacts: number;
  contacts_with_phone: number;
  email_domains: string[] | null;
  has_value: boolean;
  legacy_currency: boolean;
  activities: number;
  last_activity_on: string | null;
  whatsapp_events: number;
}

async function sampleIds(
  tx: Exec,
  pipelineId: string,
  size: number,
  signal: AbortSignal,
): Promise<string[]> {
  const counts = await tx.execute<{ stage_id: string; deals: number }>(
    sql`select stage_id, count(*)::int as deals from deals where pipeline_id = ${pipelineId} and deleted_at is null group by stage_id`,
  );
  signal.throwIfAborted();
  const quotas = allocateSample(
    counts.rows.map((r) => ({ stageId: r.stage_id, deals: r.deals })),
    size,
  );
  const ids: string[] = [];
  for (const [stageId, quota] of quotas) {
    const rows = await tx.execute<{ id: string }>(
      sql`select id from deals where pipeline_id = ${pipelineId} and stage_id = ${stageId} and deleted_at is null order by md5(id::text) limit ${quota}`,
    );
    signal.throwIfAborted();
    ids.push(...rows.rows.map((r) => r.id));
  }
  return ids;
}

function flagsOf(r: DetailRow, workDomains: string[]): string[] {
  const flags: string[] = [];
  if (r.org_id === null && r.contacts === 0) flags.push("no_company_or_contact");
  if (r.org_id === null) flags.push("no_company");
  if (r.org_id !== null && r.org_domain === null && workDomains.length === 0)
    flags.push("no_domain_evidence_in_crm");
  if (workDomains.length > 1) flags.push("several_work_email_domains");
  if (!r.has_value) flags.push("no_value");
  if (r.legacy_currency) flags.push("legacy_currency");
  if (r.activities === 0 && r.whatsapp_events === 0) flags.push("no_history");
  return flags;
}

export async function loadSample(
  tx: Exec,
  pipelineId: string,
  size: number,
  signal: AbortSignal,
): Promise<SampleDeal[]> {
  const ids = await sampleIds(tx, pipelineId, size, signal);
  if (ids.length === 0) return [];
  const idList = sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
  const rows = await tx.execute<DetailRow>(sql`
    with people as (
      select d.id as deal_id, p.id, p.primary_email::text as email, p.emails, p.phones
      from deals d
      join persons p on p.deleted_at is null and (p.id = d.person_id or (d.org_id is not null and p.org_id = d.org_id))
      where d.id in (${idList})
    ), domains as (
      select deal_id, array_agg(distinct lower(split_part(e, '@', 2))) filter (where e like '%@%') as email_domains
      from (
        select deal_id, email as e from people
        union all
        select deal_id, x->>'value' from people, jsonb_array_elements(emails) x
      ) all_emails
      group by deal_id
    )
    select d.id as deal_id, d.title, s.name as stage, s."order" as stage_order, d.status::text as status,
      o.id as org_id, o.name as org_name, nullif(btrim(o.domain), '') as org_domain,
      nullif(btrim(o.industry), '') as org_industry, nullif(btrim(o.linkedin_url), '') as org_linkedin_url,
      nullif(btrim(o.address->>'country'), '') as org_country,
      (select count(distinct id)::int from people pp where pp.deal_id = d.id) as contacts,
      (select count(distinct id)::int from people pp where pp.deal_id = d.id and jsonb_array_length(pp.phones) > 0) as contacts_with_phone,
      dm.email_domains,
      d.value is not null as has_value,
      d.legacy_currency_value is not null as legacy_currency,
      (select count(*)::int from activities a where a.deal_id = d.id) as activities,
      (select to_char(max(coalesce(a.done_at, a.due_at, a.created_at)), 'YYYY-MM-DD') from activities a where a.deal_id = d.id) as last_activity_on,
      (select count(*)::int from whatsapp_events w where d.id = any(w.deal_ids)) as whatsapp_events
    from deals d
    join stages s on s.id = d.stage_id
    left join organizations o on o.id = d.org_id and o.deleted_at is null
    left join domains dm on dm.deal_id = d.id
    where d.id in (${idList})
    order by s."order", md5(d.id::text)
  `);
  signal.throwIfAborted();
  return rows.rows.map((r) => {
    const work = (r.email_domains ?? []).filter((d) => d !== "" && !FREE_MAIL_DOMAINS.has(d));
    return {
      dealId: r.deal_id,
      title: r.title,
      stage: r.stage,
      stageOrder: r.stage_order,
      status: r.status,
      orgId: r.org_id,
      orgName: r.org_name,
      orgDomain: r.org_domain,
      orgIndustry: r.org_industry,
      orgLinkedinUrl: r.org_linkedin_url,
      orgCountry: r.org_country,
      contacts: r.contacts,
      contactsWithPhone: r.contacts_with_phone,
      workEmailDomains: work,
      hasValue: r.has_value,
      legacyCurrency: r.legacy_currency,
      activities: r.activities,
      lastActivityOn: r.last_activity_on,
      whatsappEvents: r.whatsapp_events,
      flags: flagsOf(r, work),
    };
  });
}
