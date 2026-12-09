import { asc, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import * as s from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { syntheticDefinitions } from "@/features/hula-audit/syntheticBigin";
import { makeTestDb, type TestDb } from "@/test/db";
import { repairStages } from "./repairStages";
import { rollbackRepair } from "./rollbackRepair";

let h: TestDb;
let pipelineId: string;
let otherPipelineId: string;
const defs = syntheticDefinitions();
const signal = () => AbortSignal.timeout(60_000);
const ENTERED = new Date("2025-03-01T00:00:00Z");

async function stageState(id: string) {
  return h.db
    .select({ name: s.stages.name, order: s.stages.order, closesAs: s.stages.closesAs })
    .from(s.stages)
    .where(eq(s.stages.pipelineId, id))
    .orderBy(asc(s.stages.order), asc(s.stages.name));
}

async function dealState() {
  return h.db
    .select({
      id: s.deals.id,
      stageId: s.deals.stageId,
      status: s.deals.status,
      stageEnteredAt: s.deals.stageEnteredAt,
      updatedAt: s.deals.updatedAt,
    })
    .from(s.deals)
    .orderBy(asc(s.deals.id));
}

beforeAll(async () => {
  h = await makeTestDb();
  const owner = await seedUser(h.db, { email: "owner@hula.example.test", name: "Owner" });
  await h.db.insert(s.customFieldDefs).values({
    targetEntity: "deal",
    type: "text",
    name: "Sub-pipeline",
    key: "sub_pipeline",
  });
  const trade = await seedPipelineWithStages(h.db, ["Sampling", "Enquiry", "Closed Won"], {
    name: "Trade",
  });
  const other = await seedPipelineWithStages(h.db, ["Enquiry", "Imported"], { name: "Other" });
  pipelineId = trade.pipeline.id;
  otherPipelineId = other.pipeline.id;
  const deal = (pid: string, stageId: string | undefined, status: "open" | "lost") => ({
    title: "Synthetic deal",
    pipelineId: pid,
    stageId: stageId ?? "",
    status,
    ownerId: owner.id,
    visibilityLevel: "all" as const,
    stageEnteredAt: ENTERED,
    customFields: { sub_pipeline: "Trade Standard" },
  });
  await h.db
    .insert(s.deals)
    .values([
      deal(pipelineId, trade.stages[0]?.id, "open"),
      deal(pipelineId, trade.stages[1]?.id, "lost"),
      deal(otherPipelineId, other.stages[1]?.id, "open"),
    ]);
});

afterAll(async () => {
  await h.close();
});

describe("repairStages", () => {
  it("dry run plans the repair and writes nothing", async () => {
    const before = await stageState(pipelineId);
    const r = await repairStages(h.db, defs, { pipelineName: "Trade", apply: false }, signal());
    if (!r.ok) throw r.error;
    expect(r.value.applied).toBe(false);
    expect(r.value.counts).toEqual({ reorder: 3, set_closes_as: 1, create: 3 });
    expect(await stageState(pipelineId)).toEqual(before);
  });

  it("leaves a pipeline it cannot map unchanged", async () => {
    const before = await stageState(otherPipelineId);
    const r = await repairStages(h.db, defs, { pipelineName: "Other", apply: true }, signal());
    expect(r.ok ? null : r.error.id).toBe(ERROR_IDS.HULA_REPAIR_UNRESOLVED);
    expect(await stageState(otherPipelineId)).toEqual(before);
  });

  it("applies the Bigin structure without touching deals, logs every change and is idempotent", async () => {
    const dealsBefore = await dealState();
    const r = await repairStages(h.db, defs, { pipelineName: "Trade", apply: true }, signal());
    if (!r.ok) throw r.error;
    expect(r.value.applied).toBe(true);
    expect(await stageState(pipelineId)).toEqual([
      { name: "Enquiry", order: 0, closesAs: null },
      { name: "Quote Sent", order: 1, closesAs: null },
      { name: "Follow-up-A", order: 2, closesAs: null },
      { name: "Sampling", order: 3, closesAs: null },
      { name: "Closed Won", order: 4, closesAs: "won" },
      { name: "Closed Lost", order: 5, closesAs: "lost" },
    ]);
    expect(await dealState()).toEqual(dealsBefore);
    const logs = await h.db.execute<{ n: number }>(
      sql`select count(*)::int as n from change_logs where new_value ->> 'run' = ${r.value.runId}`,
    );
    expect(logs.rows[0]?.n).toBe(7);
    const again = await repairStages(h.db, defs, { pipelineName: "Trade", apply: true }, signal());
    expect(again.ok && again.value).toMatchObject({ applied: false, runId: null });
    expect(again.ok && again.value.plan.ops).toEqual([]);
  });

  it("rolls the repair back exactly, and a second rollback changes nothing", async () => {
    const r = await repairStages(h.db, defs, { pipelineName: "Trade", apply: false }, signal());
    expect(r.ok && r.value.plan.ops).toEqual([]);
    const [log] = await h.db
      .execute<{ run: string }>(
        sql`select new_value ->> 'run' as run from change_logs where new_value ->> 'source' = 'bigin_stage_repair' limit 1`,
      )
      .then((x) => x.rows);
    const runId = log?.run ?? "";
    const dealsBefore = await dealState();
    const back = await rollbackRepair(h.db, runId, signal());
    if (!back.ok) throw back.error;
    expect(back.value).toMatchObject({ restored: 7, alreadyRestored: 0, conflicts: [] });
    expect(await stageState(pipelineId)).toEqual([
      { name: "Sampling", order: 0, closesAs: null },
      { name: "Enquiry", order: 1, closesAs: null },
      { name: "Closed Won", order: 2, closesAs: null },
    ]);
    expect(await dealState()).toEqual(dealsBefore);
    const twice = await rollbackRepair(h.db, runId, signal());
    expect(twice.ok && twice.value).toMatchObject({ restored: 0, alreadyRestored: 7 });
  });

  it("reports an unknown rollback run", async () => {
    const r = await rollbackRepair(h.db, "no-such-run", signal());
    expect(r.ok ? null : r.error.id).toBe(ERROR_IDS.HULA_REPAIR_RUN_NOT_FOUND);
  });
});
