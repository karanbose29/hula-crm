import { sql } from "drizzle-orm";
import { FREE_MAIL_DOMAINS } from "@/constants/hulaPilot";
import type { Exec } from "@/features/hula-audit/pipelineData";

export interface PipelineCompany {
  orgId: string;
  orgName: string;
  deals: number;
  domain: string | null;
  industry: string | null;
  linkedinUrl: string | null;
  workEmailDomains: string[];
}

type CompanyRow = {
  org_id: string;
  org_name: string;
  deals: number;
  domain: string | null;
  industry: string | null;
  linkedin_url: string | null;
  email_domains: string[] | null;
};

export async function pipelineOrgIds(
  tx: Exec,
  pipelineId: string,
  signal: AbortSignal,
): Promise<Set<string>> {
  const rows = await tx.execute<{ id: string }>(
    sql`select distinct o.id from deals d join organizations o on o.id = d.org_id and o.deleted_at is null where d.pipeline_id = ${pipelineId} and d.deleted_at is null`,
  );
  signal.throwIfAborted();
  return new Set(rows.rows.map((r) => r.id));
}

export async function loadCompanies(
  tx: Exec,
  pipelineId: string,
  signal: AbortSignal,
): Promise<PipelineCompany[]> {
  const rows = await tx.execute<CompanyRow>(sql`
    with orgs as (
      select o.id, o.name, count(distinct d.id)::int as deals,
        nullif(btrim(o.domain), '') as domain, nullif(btrim(o.industry), '') as industry,
        nullif(btrim(o.linkedin_url), '') as linkedin_url
      from deals d
      join organizations o on o.id = d.org_id and o.deleted_at is null
      where d.pipeline_id = ${pipelineId} and d.deleted_at is null
      group by o.id
    ), emails as (
      select p.org_id, p.primary_email::text as e from persons p join orgs on orgs.id = p.org_id where p.deleted_at is null
      union all
      select p.org_id, x->>'value' from persons p join orgs on orgs.id = p.org_id, jsonb_array_elements(p.emails) x where p.deleted_at is null
    )
    select orgs.id as org_id, orgs.name as org_name, orgs.deals, orgs.domain, orgs.industry, orgs.linkedin_url,
      (select array_agg(distinct lower(split_part(e, '@', 2))) from emails where emails.org_id = orgs.id and e like '%@%') as email_domains
    from orgs
    where orgs.domain is null or orgs.industry is null or orgs.linkedin_url is null
    order by orgs.deals desc, orgs.name
  `);
  signal.throwIfAborted();
  return rows.rows.map((r) => ({
    orgId: r.org_id,
    orgName: r.org_name,
    deals: r.deals,
    domain: r.domain,
    industry: r.industry,
    linkedinUrl: r.linkedin_url,
    workEmailDomains: (r.email_domains ?? []).filter((d) => d !== "" && !FREE_MAIL_DOMAINS.has(d)),
  }));
}
