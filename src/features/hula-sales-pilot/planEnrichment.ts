import { PILOT_COLUMN, type PilotField } from "@/constants/hulaPilot";
import type { EvidenceItem } from "./evidence";

export interface OrgSnapshot {
  id: string;
  inScope: boolean;
  domain: string | null;
  industry: string | null;
  linkedinUrl: string | null;
}

export type SkipReason =
  | "not_in_scope"
  | "already_set"
  | "kept_existing_different"
  | "invalid_value"
  | "source_not_on_domain"
  | "conflicting_evidence";

export interface Fill {
  orgId: string;
  field: PilotField;
  value: string;
  evidence: EvidenceItem;
}

export interface Skip {
  orgId: string;
  field: PilotField;
  reason: SkipReason;
}

export interface EnrichmentPlan {
  fills: Fill[];
  skipped: Skip[];
}

const DOMAIN_RE = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const LINKEDIN_RE = /^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/company\/([a-z0-9%_-]+)\/?$/i;

export function normaliseDomain(raw: string): string {
  return (
    raw
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split(/[/?#]/)[0] ?? ""
  );
}

function normaliseValue(field: PilotField, raw: string): string | null {
  if (field === "domain") {
    const d = normaliseDomain(raw);
    return DOMAIN_RE.test(d) ? d : null;
  }
  if (field === "linkedin_url") {
    const m = LINKEDIN_RE.exec(raw.trim());
    return m?.[1] === undefined ? null : `https://www.linkedin.com/company/${m[1].toLowerCase()}`;
  }
  const v = raw.trim().replace(/\s+/g, " ");
  return v.length === 0 ? null : v;
}

function sourceOnDomain(sourceUrl: string, domain: string): boolean {
  const host = normaliseDomain(new URL(sourceUrl).hostname);
  return host === domain || host.endsWith(`.${domain}`);
}

function current(org: OrgSnapshot, field: PilotField): string | null {
  const v = org[PILOT_COLUMN[field]];
  return v === null || v.trim() === "" ? null : v;
}

function same(field: PilotField, a: string, b: string): boolean {
  if (field === "domain") return normaliseDomain(a) === normaliseDomain(b);
  return (normaliseValue(field, a) ?? a).toLowerCase() === b.toLowerCase();
}

function judge(org: OrgSnapshot | undefined, it: EvidenceItem): Fill | SkipReason {
  if (org?.inScope !== true) return "not_in_scope";
  const value = normaliseValue(it.field, it.value);
  if (value === null) return "invalid_value";
  const existing = current(org, it.field);
  if (existing !== null)
    return same(it.field, existing, value) ? "already_set" : "kept_existing_different";
  if (it.field === "domain" && it.basis === "fact" && !sourceOnDomain(it.sourceUrl, value))
    return "source_not_on_domain";
  return { orgId: org.id, field: it.field, value, evidence: it };
}

export function planEnrichment(
  orgs: ReadonlyMap<string, OrgSnapshot>,
  items: EvidenceItem[],
): EnrichmentPlan {
  const fills = new Map<string, Fill>();
  const conflicted = new Set<string>();
  const skipped: Skip[] = [];
  for (const it of items) {
    const key = `${it.orgId}:${it.field}`;
    if (conflicted.has(key)) continue;
    const verdict = judge(orgs.get(it.orgId), it);
    if (typeof verdict === "string") {
      skipped.push({ orgId: it.orgId, field: it.field, reason: verdict });
      continue;
    }
    const earlier = fills.get(key);
    if (earlier === undefined) {
      fills.set(key, verdict);
    } else if (earlier.value !== verdict.value) {
      fills.delete(key);
      conflicted.add(key);
      skipped.push({ orgId: it.orgId, field: it.field, reason: "conflicting_evidence" });
    }
  }
  return { fills: [...fills.values()], skipped };
}
