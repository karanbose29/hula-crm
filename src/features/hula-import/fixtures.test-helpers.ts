import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

type Row = Record<string, string>;

function toCsv(rows: Row[]): string {
  const first = rows[0];
  if (first === undefined) return "";
  const headers = Object.keys(first);
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
  return [headers.join(","), ...rows.map((r) => headers.map((h) => cell(r[h] ?? "")).join(","))]
    .join("\n")
    .concat("\n");
}

const json = (v: unknown) => JSON.stringify(v);

export const ORGS: Row[] = [
  {
    canonical_id: "o-brand",
    name: "Brand A",
    domain: "branda.example.test",
    website: "https://branda.example.test",
    phone: "",
    country: "US",
    address: "1 Main St",
    owner_source: "Pat Owner",
    labels: "Warm lead",
    description: "Synthetic buyer",
    created_at: "2024-03-05 10:11:12",
  },
  {
    canonical_id: "o-mill",
    name: "Mill B",
    domain: "",
    website: "",
    phone: "",
    country: "IN",
    address: "",
    owner_source: "Unknown Person",
    labels: "",
    description: "",
    created_at: "",
  },
  {
    canonical_id: "o-quiet",
    name: "",
    domain: "",
    website: "",
    phone: "",
    country: "",
    address: "",
    owner_source: "",
    labels: "",
    description: "",
    created_at: "",
  },
];

export const PEOPLE: Row[] = [
  {
    canonical_id: "p-buyer",
    first_name: "Ana",
    last_name: "Buyer",
    full_name: "Ana Buyer",
    primary_email: "ana@brand.example.test",
    emails: json(["ana@brand.example.test", "ana2@brand.example.test"]),
    phones: json([{ source: "+1 415 555 0100", e164: "+14155550100", status: "ok" }]),
    phones_e164: json(["+14155550100"]),
    org_canonical_id: "o-brand",
    title: "Buyer",
    country: "US",
    owner_source: "Pat Owner",
    linkedin: "",
    bigin_custom_fields: json({ "Contact Type": "Brand", "Lead Source": "Email - Inbound" }),
    review_flags: "",
    created_at: "2024-03-05 11:00:00",
  },
  {
    canonical_id: "p-supplier",
    first_name: "Sam",
    last_name: "Supplier",
    full_name: "Sam Supplier",
    primary_email: "sam@mill.example.test",
    emails: json(["sam@mill.example.test"]),
    phones: json([]),
    phones_e164: json([]),
    org_canonical_id: "o-mill",
    title: "",
    country: "IN",
    owner_source: "",
    linkedin: "",
    bigin_custom_fields: json({ "Contact Type": "Supplier" }),
    review_flags: "no_phone",
    created_at: "",
  },
  {
    canonical_id: "p-loose",
    first_name: "",
    last_name: "",
    full_name: "Lee Loose",
    primary_email: "",
    emails: json([]),
    phones: json([{ source: "0044 20 7946 0000", e164: null, status: "unparsed" }]),
    phones_e164: json([]),
    org_canonical_id: "",
    title: "",
    country: "",
    owner_source: "Pat Owner",
    linkedin: "",
    bigin_custom_fields: json({}),
    review_flags: "no_email|no_company|needs_enrichment",
    created_at: "",
  },
];

const deal = (over: Row): Row => ({
  canonical_id: "",
  title: "",
  pipeline: "Sales",
  sub_pipeline: "Sales Pipeline Standard",
  stage: "Qualification",
  status: "open",
  owner_source: "Pat Owner",
  amount_usd: "",
  amount_source: "",
  currency_source: "",
  legacy_currency_value: "",
  amount_review: "",
  close_date: "",
  person_canonical_id: "p-buyer",
  org_canonical_id: "o-brand",
  tags: "",
  description: "",
  lost_reason: "",
  source_channel: "",
  region: "",
  course_type: "",
  deal_year: "",
  product_type: "",
  pd_status: "",
  created_at: "2024-03-05 12:00:00",
  won_time: "",
  lost_time: "",
  ...over,
});

export const DEALS: Row[] = [
  deal({
    canonical_id: "d-open",
    title: "Brand A order",
    amount_usd: "1000.00",
    amount_source: "1000",
    currency_source: "USD",
    close_date: "2025-01-31",
    tags: "USA, Streetwear",
    region: "United States",
  }),
  deal({
    canonical_id: "d-won",
    title: "Brand A reorder",
    stage: "Negotiation",
    pd_status: "won",
    won_time: "2024-06-01 09:00:00",
  }),
  deal({
    canonical_id: "d-lost",
    title: "Brand A sample",
    pipeline: "Course",
    sub_pipeline: "Course Standard",
    stage: "Lost",
    status: "lost",
    tags: "recovered-lost",
    lost_reason: "Price",
  }),
  deal({
    canonical_id: "d-fx",
    title: "Brand A EU",
    amount_usd: "1100.00",
    amount_source: "1000",
    currency_source: "EUR",
    legacy_currency_value: json({
      amount: 1000,
      currency: "EUR",
      fx_rate_to_usd: 1.1,
      fx_rate_date: "2024-03-01",
      fx_source: "ecb",
      origin: "zoho_bigin",
    }),
  }),
  deal({ canonical_id: "d-tbd", title: "Brand A tbd", amount_review: "missing_amount" }),
  deal({
    canonical_id: "d-vendor",
    title: "Mill B onboarding",
    sub_pipeline: "Vendor",
    stage: "Contacted",
    amount_usd: "500.00",
    amount_source: "500",
    currency_source: "USD",
    person_canonical_id: "p-supplier",
    org_canonical_id: "o-mill",
  }),
];

export const NOTES: Row[] = [
  {
    canonical_id: "n-deal",
    parent_type: "deal",
    parent_canonical_id: "d-open",
    body: "Discussed MOQ",
    created_at: "2024-03-07 08:00:00",
    author_source: "Pat Owner",
    source_ids: "[]",
  },
  {
    canonical_id: "n-unknown",
    parent_type: "unknown",
    parent_canonical_id: "p-buyer",
    body: "Prefers email",
    created_at: "",
    author_source: "",
    source_ids: "[]",
  },
  {
    canonical_id: "n-orphan",
    parent_type: "unknown",
    parent_canonical_id: "",
    body: "No parent",
    created_at: "",
    author_source: "",
    source_ids: "[]",
  },
];

const activity = (over: Row): Row => ({
  canonical_id: "",
  type: "Call",
  subject: "",
  description: "",
  due_date: "",
  status: "",
  done: "False",
  done_at: "",
  priority: "",
  owner_source: "Pat Owner",
  deal_canonical_id: "",
  person_canonical_id: "",
  org_canonical_id: "",
  created_at: "",
  link_rule: "source_id",
  source_ids: "[]",
  ...over,
});

export const ACTIVITIES: Row[] = [
  activity({
    canonical_id: "a-call",
    subject: "Intro call",
    done: "True",
    done_at: "2024-03-08 10:00:00",
    deal_canonical_id: "d-open",
  }),
  activity({
    canonical_id: "a-email",
    type: "Follow-up email",
    subject: "Send deck",
    due_date: "2025-02-01",
    person_canonical_id: "p-buyer",
  }),
  activity({ canonical_id: "a-alone", type: "", subject: "", link_rule: "standalone" }),
];

export const STAGE_HISTORY: Row[] = [
  {
    source_id: "zoho_bigin:stage_history:1",
    deal_canonical_id: "d-open",
    stage: "Qualification",
    moved_to: "",
    duration_days: "1",
    modified_by_source: "Pat Owner",
    modified_at: "2024-03-06 10:00:00",
    amount: "",
    closing_date: "",
  },
  {
    source_id: "zoho_bigin:stage_history:2",
    deal_canonical_id: "",
    stage: "Lost",
    moved_to: "",
    duration_days: "",
    modified_by_source: "",
    modified_at: "",
    amount: "",
    closing_date: "",
  },
];

export function recordTypeRows(): Row[] {
  const side: Record<string, string> = {
    "o-mill": "vendor",
    "p-supplier": "vendor",
    "d-vendor": "vendor",
  };
  const row = (entity: string, id: string) => ({
    entity,
    canonical_id: id,
    record_type: side[id] ?? "buyer",
    reason: "rule",
  });
  return [
    ...ORGS.map((o) => row("organization", o.canonical_id ?? "")),
    ...PEOPLE.map((p) => row("person", p.canonical_id ?? "")),
    ...DEALS.map((d) => row("deal", d.canonical_id ?? "")),
  ];
}

export interface CanonicalFixture {
  dir: string;
  recordTypesFile: string;
  ownersFile: string;
}

export async function writeCanonicalFixture(
  over: { recordTypes?: Row[]; deals?: Row[]; owners?: Record<string, string> } = {},
): Promise<CanonicalFixture> {
  const dir = await mkdtemp(path.join(tmpdir(), "hula-canonical-"));
  const files: Record<string, Row[]> = {
    "organizations.csv": ORGS,
    "people.csv": PEOPLE,
    "deals.csv": over.deals ?? DEALS,
    "notes.csv": NOTES,
    "activities.csv": ACTIVITIES,
    "stage_history.csv": STAGE_HISTORY,
    "record_types.csv": over.recordTypes ?? recordTypeRows(),
  };
  for (const [name, rows] of Object.entries(files))
    await writeFile(path.join(dir, name), toCsv(rows));
  const ownersFile = path.join(dir, "owners.json");
  await writeFile(
    ownersFile,
    JSON.stringify(over.owners ?? { "Pat Owner": "pat@hula.example.test" }),
  );
  return { dir, recordTypesFile: path.join(dir, "record_types.csv"), ownersFile };
}
