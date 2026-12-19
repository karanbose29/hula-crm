import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { changeLogs } from "@/db/schema";
import { visibilityGroups } from "@/db/schema/identity";
import { channelVersions } from "@/db/schema/realtime";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { createDeal } from "./dealActions";
import { adminSession, createSession, regularSession, seedSettings } from "./dealMove.test-helpers";
import { moveDealToPipeline } from "./dealPipelineMove";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];
const SIG = () => new AbortController().signal;

async function setup(db: Db, targetOverrides?: Parameters<typeof seedPipelineWithStages>[2]) {
  await seedSettings(db);
  const u = await seedUser(db);
  const from = await seedPipelineWithStages(db, ["Enquiry", "Sampling"]);
  const to = await seedPipelineWithStages(db, ["Reorder", "Costing", "PO placed"], targetOverrides);
  const created = await createDeal(
    db,
    createSession(u.id),
    { title: "Northfold", pipelineId: from.pipeline.id, stageId: from.stages[1]?.id ?? "" },
    SIG(),
  );
  if (created.ok === false) throw new Error(`createDeal failed: ${created.error.message}`);
  return { u, from, to, deal: created.value };
}

function input(deal: { id: string; updatedAt: Date }, toPipelineId: string, toStageId: string) {
  return {
    dealId: deal.id,
    toPipelineId,
    toStageId,
    expectedUpdatedAt: deal.updatedAt.toISOString(),
  };
}

describe("moveDealToPipeline", () => {
  it("moves the deal to the chosen stage of another pipeline and restarts its stage time", async () => {
    await withTestDb(async (db) => {
      const { u, to, deal } = await setup(db);
      const target = to.stages[1]?.id ?? "";
      const r = await moveDealToPipeline(
        db,
        adminSession(u.id),
        input(deal, to.pipeline.id, target),
        SIG(),
      );
      expect(r.ok).toBe(true);
      if (r.ok === false) return;
      expect(r.value.pipelineId).toBe(to.pipeline.id);
      expect(r.value.stageId).toBe(target);
      expect(r.value.stageEnteredAt.getTime()).toBeGreaterThanOrEqual(
        deal.stageEnteredAt.getTime(),
      );
    });
  });

  it("records both the pipeline and the stage change in the deal history", async () => {
    await withTestDb(async (db) => {
      const { u, from, to, deal } = await setup(db);
      const target = to.stages[0]?.id ?? "";
      await moveDealToPipeline(db, adminSession(u.id), input(deal, to.pipeline.id, target), SIG());
      const logs = await db.select().from(changeLogs).where(eq(changeLogs.entityId, deal.id));
      const pipelineLog = logs.find((l) => l.field === "pipelineId");
      const stageLog = logs.find((l) => l.field === "stageId");
      expect(pipelineLog?.oldValue).toBe(from.pipeline.id);
      expect(pipelineLog?.newValue).toBe(to.pipeline.id);
      expect(stageLog?.oldValue).toBe(deal.stageId);
      expect(stageLog?.newValue).toBe(target);
    });
  });

  it("tells both the old and the new board that something changed", async () => {
    await withTestDb(async (db) => {
      const { u, from, to, deal } = await setup(db);
      const version = async (pipelineId: string) => {
        const [row] = await db
          .select()
          .from(channelVersions)
          .where(eq(channelVersions.channel, `pipeline:${pipelineId}`));
        return Number(row?.version ?? 0);
      };
      const fromBefore = await version(from.pipeline.id);
      const toBefore = await version(to.pipeline.id);
      await moveDealToPipeline(
        db,
        adminSession(u.id),
        input(deal, to.pipeline.id, to.stages[0]?.id ?? ""),
        SIG(),
      );
      expect(await version(from.pipeline.id)).toBeGreaterThan(fromBefore);
      expect(await version(to.pipeline.id)).toBeGreaterThan(toBefore);
    });
  });

  it("refuses a stage that is not in the target pipeline", async () => {
    await withTestDb(async (db) => {
      const { u, from, to, deal } = await setup(db);
      const r = await moveDealToPipeline(
        db,
        adminSession(u.id),
        input(deal, to.pipeline.id, from.stages[0]?.id ?? ""),
        SIG(),
      );
      expect(r.ok).toBe(false);
      if (r.ok === true) return;
      expect(r.error.id).toBe("E_DEAL_003");
    });
  });

  it("refuses an archived target pipeline", async () => {
    await withTestDb(async (db) => {
      const { u, to, deal } = await setup(db, { isArchived: true });
      const r = await moveDealToPipeline(
        db,
        adminSession(u.id),
        input(deal, to.pipeline.id, to.stages[0]?.id ?? ""),
        SIG(),
      );
      expect(r.ok).toBe(false);
      if (r.ok === true) return;
      expect(r.error.id).toBe("E_DEAL_003");
    });
  });

  it("refuses a pipeline of another record type, so buyer deals never land in vendor pipelines", async () => {
    await withTestDb(async (db) => {
      const { u, to, deal } = await setup(db, { recordType: "vendor" });
      const r = await moveDealToPipeline(
        db,
        adminSession(u.id),
        input(deal, to.pipeline.id, to.stages[0]?.id ?? ""),
        SIG(),
      );
      expect(r.ok).toBe(false);
      if (r.ok === true) return;
      expect(r.error.id).toBe("E_DEAL_021");
    });
  });

  it("refuses a restricted pipeline the user cannot see", async () => {
    await withTestDb(async (db) => {
      const [group] = await db.insert(visibilityGroups).values({ name: "Leadership" }).returning();
      const { u, to, deal } = await setup(db, { visibilityGroupId: group?.id ?? null });
      const r = await moveDealToPipeline(
        db,
        regularSession(u.id),
        input(deal, to.pipeline.id, to.stages[0]?.id ?? ""),
        SIG(),
      );
      expect(r.ok).toBe(false);
      if (r.ok === true) return;
      expect(r.error.id).toBe("E_PERM_001");
    });
  });

  it("refuses a user who may not edit the deal", async () => {
    await withTestDb(async (db) => {
      const { to, deal } = await setup(db);
      const other = await seedUser(db);
      const r = await moveDealToPipeline(
        db,
        regularSession(other.id),
        input(deal, to.pipeline.id, to.stages[0]?.id ?? ""),
        SIG(),
      );
      expect(r.ok).toBe(false);
      if (r.ok === true) return;
      expect(r.error.id).toBe("E_PERM_001");
    });
  });

  it("refuses a stale save made over someone else's change", async () => {
    await withTestDb(async (db) => {
      const { u, to, deal } = await setup(db);
      const r = await moveDealToPipeline(
        db,
        adminSession(u.id),
        {
          ...input(deal, to.pipeline.id, to.stages[0]?.id ?? ""),
          expectedUpdatedAt: "2020-01-01T00:00:00.000Z",
        },
        SIG(),
      );
      expect(r.ok).toBe(false);
      if (r.ok === true) return;
      expect(r.error.id).toBe("E_DEAL_002");
    });
  });
});
