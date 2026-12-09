import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as s from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { makeTestDb, type TestDb } from "@/test/db";
import { inReadOnlyTransaction, runAudit } from "./runAudit";
import { syntheticDefinitions } from "./syntheticBigin";

let h: TestDb;

const READ_ONLY_SQL_TRANSACTION = "25006";

const signal = () => AbortSignal.timeout(60_000);

beforeAll(async () => {
  h = await makeTestDb();
  const owner = await seedUser(h.db, { email: "owner@hula.example.test", name: "Owner" });
  const { pipeline, stages } = await seedPipelineWithStages(
    h.db,
    ["Sampling", "Qualification", "Imported"],
    { name: "Trade" },
  );
  const [org] = await h.db
    .insert(s.organizations)
    .values([
      { name: "Example  Apparel", ownerId: owner.id, visibilityLevel: "all" },
      { name: "example apparel", ownerId: owner.id, visibilityLevel: "all" },
    ])
    .returning();
  if (org === undefined) throw new TypeError("org insert failed");
  await h.db.insert(s.persons).values({
    name: "Pat Example",
    ownerId: owner.id,
    visibilityLevel: "all",
    orgId: org.id,
  });
  await h.db.insert(s.customFieldDefs).values({
    targetEntity: "deal",
    type: "text",
    name: "Sub-pipeline",
    key: "sub_pipeline",
  });
  const base = {
    pipelineId: pipeline.id,
    ownerId: owner.id,
    visibilityLevel: "all" as const,
    customFields: { sub_pipeline: "Trade Standard" },
  };
  await h.db.insert(s.deals).values([
    { ...base, title: "Short", stageId: stages[0]?.id ?? "", orgId: org.id },
    { ...base, title: "Q".repeat(80), stageId: stages[1]?.id ?? "" },
    { ...base, title: "Imported one", stageId: stages[2]?.id ?? "", status: "lost" },
  ]);
});

afterAll(async () => {
  await h.close();
});

describe("runAudit", () => {
  it("reports the pipeline against Bigin with aggregate counts only", async () => {
    const report = await runAudit(h.db, syntheticDefinitions(), signal());
    const trade = report.pipelines.find((p) => p.name === "Trade");
    expect(trade?.deals).toBe(3);
    expect(trade?.chosen?.subPipeline).toBe("Trade Standard");
    expect(trade?.orderMatchesBigin).toBe(false);
    expect(trade?.dealsInUnknownStages).toBe(1);
    expect(trade?.dealsInRenamedStages).toBe(1);
    expect(report.quality.totals?.deals).toBe(3);
    expect(report.quality.organizations?.duplicateNameGroups).toBe(1);
    expect(report.quality.organizations?.nameSpacingIssues).toBe(1);
    expect(report.quality.persons?.withoutEmail).toBe(1);
    expect(report.quality.deals?.longTitles).toBe(1);
    expect(report.quality.deals?.withoutOrgOrPerson).toBe(2);
    expect(report.quality.deals?.withoutImportSource).toBe(3);
    expect(report.quality.dealStatus?.lostWithoutLostTime).toBe(1);
    expect(JSON.stringify(report)).not.toContain("Example");
  });

  it("runs its work in a transaction that rejects writes", async () => {
    await expect(
      inReadOnlyTransaction(h.db, signal(), (tx) =>
        tx.execute(sql`update deals set title = 'changed'`),
      ),
    ).rejects.toMatchObject({ cause: { code: READ_ONLY_SQL_TRANSACTION } });
    const [row] = await h.db
      .select({ n: sql<number>`count(*)::int` })
      .from(s.deals)
      .where(sql`title = 'changed'`);
    expect(row?.n).toBe(0);
  });
});
