import { eq } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { createActorAwarePool, runAsDbActor } from "@/db/actorPool";
import * as schema from "@/db/schema";
import { deals } from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { makeTestDb, type TestDb } from "@/test/db";

let h: TestDb;
let pool: Pool;
let db: NodePgDatabase<typeof schema>;
let agentId: string;
let humanId: string;
let pipelineId: string;
let stageIds: string[];

beforeAll(async () => {
  h = await makeTestDb();
  pool = createActorAwarePool({ connectionString: h.url, max: 2 });
  db = drizzle(pool, { schema });
  agentId = (await seedUser(h.db, { actorType: "ai_agent", actorLabel: "agent-sales" })).id;
  humanId = (await seedUser(h.db)).id;
  const seeded = await seedPipelineWithStages(h.db, ["Lead", "Proposal"]);
  pipelineId = seeded.pipeline.id;
  stageIds = seeded.stages.map((s) => s.id);
});

afterAll(async () => {
  await pool.end();
  await h.close();
});

async function seedOpenDeal(): Promise<string> {
  const [deal] = await h.db
    .insert(deals)
    .values({
      title: "Guarded deal",
      pipelineId,
      stageId: stageIds[0]!,
      ownerId: humanId,
      visibilityLevel: "all",
    })
    .returning();
  return deal!.id;
}

async function failureMessage(work: Promise<unknown>): Promise<string> {
  try {
    await work;
    return "";
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    return cause instanceof Error ? cause.message : String(cause);
  }
}

const asAgent = <T>(fn: () => Promise<T>) =>
  runAsDbActor({ userId: agentId, viaClientId: "c" }, fn);
const asHuman = <T>(fn: () => Promise<T>) =>
  runAsDbActor({ userId: humanId, viaClientId: null }, fn);

it("refuses to let an AI agent mark a deal won", async () => {
  const id = await seedOpenDeal();
  expect(
    await failureMessage(
      asAgent(() => db.update(deals).set({ status: "won" }).where(eq(deals.id, id))),
    ),
  ).toContain(ERROR_IDS.DEAL_AGENT_CLOSE_FORBIDDEN);
});

it("refuses to let an AI agent mark a deal lost", async () => {
  const id = await seedOpenDeal();
  expect(
    await failureMessage(
      asAgent(() => db.update(deals).set({ status: "lost" }).where(eq(deals.id, id))),
    ),
  ).toContain(ERROR_IDS.DEAL_AGENT_CLOSE_FORBIDDEN);
});

it("refuses to let an AI agent create a deal that is already closed", async () => {
  expect(
    await failureMessage(
      asAgent(() =>
        db.insert(deals).values({
          title: "Closed at birth",
          status: "won",
          pipelineId,
          stageId: stageIds[0]!,
          ownerId: agentId,
          visibilityLevel: "all",
        }),
      ),
    ),
  ).toContain(ERROR_IDS.DEAL_AGENT_CLOSE_FORBIDDEN);
});

it("lets an AI agent move a deal to another stage", async () => {
  const id = await seedOpenDeal();
  await asAgent(() => db.update(deals).set({ stageId: stageIds[1]! }).where(eq(deals.id, id)));
  const [row] = await h.db.select().from(deals).where(eq(deals.id, id));
  expect(row!.stageId).toBe(stageIds[1]);
});

it("lets a human mark a deal won", async () => {
  const id = await seedOpenDeal();
  await asHuman(() => db.update(deals).set({ status: "won" }).where(eq(deals.id, id)));
  const [row] = await h.db.select().from(deals).where(eq(deals.id, id));
  expect(row!.status).toBe("won");
});
