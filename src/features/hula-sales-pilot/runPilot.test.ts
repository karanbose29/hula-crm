import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { PILOT_PROVIDER_LABEL } from "@/constants/hulaPilot";
import * as s from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { makeTestDb, type TestDb } from "@/test/db";
import type { EvidenceFile } from "./evidence";
import { rollbackPilot } from "./rollbackPilot";
import { runPilot } from "./runPilot";

let h: TestDb;
const ids: Record<"knits" | "dyes" | "mills" | "outside", string> = {
  knits: "",
  dyes: "",
  mills: "",
  outside: "",
};
const signal = () => AbortSignal.timeout(60_000);

async function domainOf(id: string): Promise<string | null> {
  const [row] = await h.db
    .select({ domain: s.organizations.domain })
    .from(s.organizations)
    .where(eq(s.organizations.id, id));
  return row?.domain ?? null;
}

const evidence = (): EvidenceFile => ({
  checkedOn: "2026-12-11",
  items: [
    {
      orgId: ids.knits,
      field: "domain",
      value: "acme-knits.example",
      sourceUrl: "https://www.acme-knits.example/contact",
      confidence: "high",
      basis: "fact",
    },
    {
      orgId: ids.dyes,
      field: "domain",
      value: "other-dyes.example",
      sourceUrl: "https://other-dyes.example/",
      confidence: "high",
      basis: "fact",
    },
    {
      orgId: ids.outside,
      field: "domain",
      value: "outside.example",
      sourceUrl: "https://outside.example/",
      confidence: "high",
      basis: "fact",
    },
  ],
});

const opts = (apply: boolean, withEvidence = true, scope: "sample" | "pipeline" = "sample") => ({
  pipelineName: "Pilot Sales",
  size: 40,
  scope,
  evidence: withEvidence ? evidence() : null,
  apply,
});

beforeAll(async () => {
  h = await makeTestDb();
  const owner = await seedUser(h.db, { email: "admin@hula.example.test", isAdmin: true });
  const sales = await seedPipelineWithStages(h.db, ["Lead In", "Cold-1"], { name: "Pilot Sales" });
  const other = await seedPipelineWithStages(h.db, ["Lead In"], { name: "Elsewhere" });
  const org = async (name: string, domain: string | null) => {
    const [row] = await h.db
      .insert(s.organizations)
      .values({ name, domain, ownerId: owner.id, visibilityLevel: "all" })
      .returning({ id: s.organizations.id });
    return row?.id ?? "";
  };
  ids.knits = await org("Acme Knits", null);
  ids.dyes = await org("Acme Dyes", "acme-dyes.example");
  ids.mills = await org("Acme Mills", null);
  ids.outside = await org("Outside Co", null);
  await h.db.insert(s.persons).values([
    {
      name: "Synthetic Buyer",
      primaryEmail: "buyer@acme-knits.example",
      emails: [{ label: "work", value: "buyer@gmail.com", primary: false }],
      orgId: ids.knits,
      ownerId: owner.id,
      visibilityLevel: "all",
    },
  ]);
  const deal = (pipelineId: string, stageId: string | undefined, orgId: string) => ({
    title: "Synthetic deal",
    pipelineId,
    stageId: stageId ?? "",
    orgId,
    ownerId: owner.id,
    visibilityLevel: "all" as const,
  });
  await h.db
    .insert(s.deals)
    .values([
      deal(sales.pipeline.id, sales.stages[0]?.id, ids.knits),
      deal(sales.pipeline.id, sales.stages[0]?.id, ids.dyes),
      deal(sales.pipeline.id, sales.stages[1]?.id, ids.mills),
      deal(other.pipeline.id, other.stages[0]?.id, ids.outside),
    ]);
});

afterAll(async () => {
  await h.close();
});

describe("runPilot", () => {
  it("lists a sample from every stage in a read-only transaction", async () => {
    const r = await runPilot(h.db, opts(false, false), signal());
    if (!r.ok) throw r.error;
    expect(r.value.counts).toEqual({
      sampleDeals: 3,
      sampleCompanies: 3,
      companiesWithGaps: 0,
      fills: 0,
      skipped: 0,
    });
    const knits = r.value.sample.find((d) => d.orgId === ids.knits);
    expect(knits?.workEmailDomains).toEqual(["acme-knits.example"]);
    expect(knits?.stage).toBe("Lead In");
    expect(r.value.sample.find((d) => d.orgId === ids.mills)?.flags).toContain(
      "no_domain_evidence_in_crm",
    );
  });

  it("dry run plans fills only for empty fields of sampled companies and writes nothing", async () => {
    const r = await runPilot(h.db, opts(false), signal());
    if (!r.ok) throw r.error;
    expect(r.value.applied).toBe(false);
    expect(r.value.fills).toEqual([
      expect.objectContaining({ orgId: ids.knits, field: "domain", value: "acme-knits.example" }),
    ]);
    expect(r.value.skipped).toEqual([
      { orgId: ids.dyes, field: "domain", reason: "kept_existing_different" },
      { orgId: ids.outside, field: "domain", reason: "not_in_scope" },
    ]);
    expect(await domainOf(ids.knits)).toBeNull();
  });

  it("applies with provenance in the history, is idempotent and rolls back exactly", async () => {
    const r = await runPilot(h.db, opts(true), signal());
    if (!r.ok) throw r.error;
    expect(r.value.applied).toBe(true);
    expect(await domainOf(ids.knits)).toBe("acme-knits.example");
    expect(await domainOf(ids.dyes)).toBe("acme-dyes.example");
    expect(await domainOf(ids.outside)).toBeNull();
    const logs = await h.db.execute<{ value: string; providers: string[]; basis: string }>(
      sql`select new_value->>'value' as value, new_value->'providers' as providers, new_value->>'basis' as basis from change_logs where entity_id = ${ids.knits}`,
    );
    expect(logs.rows).toEqual([
      { value: "acme-knits.example", providers: [PILOT_PROVIDER_LABEL], basis: "fact" },
    ]);

    const again = await runPilot(h.db, opts(true), signal());
    if (!again.ok) throw again.error;
    expect(again.value.applied).toBe(false);
    expect(again.value.counts.fills).toBe(0);

    const runId = r.value.runId ?? "";
    const back = await rollbackPilot(h.db, runId, signal());
    if (!back.ok) throw back.error;
    expect(back.value).toMatchObject({ restored: 1, alreadyRestored: 0, conflicts: [] });
    expect(await domainOf(ids.knits)).toBeNull();
    const twice = await rollbackPilot(h.db, runId, signal());
    if (!twice.ok) throw twice.error;
    expect(twice.value).toMatchObject({ restored: 0, alreadyRestored: 1, conflicts: [] });
  });

  it("reports an unknown run id", async () => {
    const r = await rollbackPilot(h.db, "no-such-run", signal());
    expect(r.ok ? null : r.error.id).toBe(ERROR_IDS.HULA_PILOT_RUN_NOT_FOUND);
  });

  it("pipeline scope lists every company with an empty field and accepts evidence for any of them", async () => {
    const r = await runPilot(h.db, opts(false, false, "pipeline"), signal());
    if (!r.ok) throw r.error;
    expect(r.value.sample).toEqual([]);
    const listed = r.value.companies.map((c) => c.orgId).sort();
    expect(listed).toEqual([ids.dyes, ids.knits, ids.mills].sort());
    expect(r.value.companies.find((c) => c.orgId === ids.knits)?.workEmailDomains).toEqual([
      "acme-knits.example",
    ]);
    const outside = await runPilot(h.db, opts(false, true, "pipeline"), signal());
    if (!outside.ok) throw outside.error;
    expect(outside.value.skipped).toContainEqual({
      orgId: ids.outside,
      field: "domain",
      reason: "not_in_scope",
    });
  });
});
