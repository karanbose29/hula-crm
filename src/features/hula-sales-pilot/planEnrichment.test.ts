import { describe, expect, it } from "vitest";
import type { EvidenceItem } from "./evidence";
import { type OrgSnapshot, planEnrichment } from "./planEnrichment";

const ORG = "00000000-0000-4000-8000-000000000001";
const OTHER = "00000000-0000-4000-8000-000000000002";

const org = (over: Partial<OrgSnapshot> = {}): OrgSnapshot => ({
  id: ORG,
  inScope: true,
  domain: null,
  industry: null,
  linkedinUrl: null,
  ...over,
});

const item = (over: Partial<EvidenceItem> = {}): EvidenceItem => ({
  orgId: ORG,
  field: "domain",
  value: "acme-knits.example",
  sourceUrl: "https://www.acme-knits.example/about",
  confidence: "high",
  basis: "fact",
  ...over,
});

const plan = (orgs: OrgSnapshot[], items: EvidenceItem[]) =>
  planEnrichment(new Map(orgs.map((o) => [o.id, o])), items);

describe("planEnrichment", () => {
  it("fills an empty domain from the company's own site, normalised", () => {
    const r = plan([org()], [item({ value: "https://WWW.Acme-Knits.example/" })]);
    expect(r.fills).toEqual([
      expect.objectContaining({ orgId: ORG, field: "domain", value: "acme-knits.example" }),
    ]);
    expect(r.skipped).toEqual([]);
  });

  it("never overwrites a value that is already there, and lists a different one for review", () => {
    const r = plan(
      [org({ domain: "acme.example", industry: "Apparel" })],
      [item(), item({ field: "industry", value: "Apparel" })],
    );
    expect(r.fills).toEqual([]);
    expect(r.skipped).toEqual([
      { orgId: ORG, field: "domain", reason: "kept_existing_different" },
      { orgId: ORG, field: "industry", reason: "already_set" },
    ]);
  });

  it("refuses a company outside the pilot sample", () => {
    const r = plan([org({ inScope: false })], [item(), item({ orgId: OTHER })]);
    expect(r.fills).toEqual([]);
    expect(r.skipped.map((s) => s.reason)).toEqual(["not_in_scope", "not_in_scope"]);
  });

  it("refuses a domain stated as fact when the source page is on another site", () => {
    const r = plan([org()], [item({ sourceUrl: "https://directory.example/acme" })]);
    expect(r.skipped).toEqual([{ orgId: ORG, field: "domain", reason: "source_not_on_domain" }]);
  });

  it("accepts a domain inferred from another site when marked as inference", () => {
    const r = plan(
      [org()],
      [item({ sourceUrl: "https://directory.example/acme", basis: "inference" })],
    );
    expect(r.fills).toHaveLength(1);
  });

  it("refuses an invalid domain or a LinkedIn link that is not a company page", () => {
    const r = plan(
      [org()],
      [
        item({ value: "not a domain" }),
        item({ field: "linkedin_url", value: "https://www.linkedin.com/in/someone" }),
      ],
    );
    expect(r.skipped.map((s) => s.reason)).toEqual(["invalid_value", "invalid_value"]);
  });

  it("refuses both claims when two items disagree about one field", () => {
    const r = plan([org()], [item(), item({ value: "acme-other.example", basis: "inference" })]);
    expect(r.fills).toEqual([]);
    expect(r.skipped).toEqual([{ orgId: ORG, field: "domain", reason: "conflicting_evidence" }]);
  });

  it("keeps a LinkedIn company page in a canonical form", () => {
    const r = plan(
      [org()],
      [
        item({
          field: "linkedin_url",
          value: "linkedin.com/company/acme-knits/",
          sourceUrl: "https://www.linkedin.com/company/acme-knits/",
        }),
      ],
    );
    expect(r.fills[0]?.value).toBe("https://www.linkedin.com/company/acme-knits");
  });
});
