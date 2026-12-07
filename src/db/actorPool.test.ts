import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { makeTestDb, type TestDb } from "@/test/db";
import { createActorAwarePool, runAsDbActor } from "./actorPool";
import * as schema from "./schema";
import { changeLogs, users } from "./schema";

let h: TestDb;
let pool: Pool;
let db: NodePgDatabase<typeof schema>;
let agentId: string;
let humanId: string;

beforeAll(async () => {
  h = await makeTestDb();
  pool = createActorAwarePool({ connectionString: h.url, max: 1 });
  db = drizzle(pool, { schema });
  const [agent] = await h.db
    .insert(users)
    .values({
      email: "pool-agent@test.com",
      name: "Agent",
      actorType: "ai_agent",
      actorLabel: "agent-presales",
    })
    .returning();
  const [human] = await h.db
    .insert(users)
    .values({ email: "pool-human@test.com", name: "Pool Human" })
    .returning();
  agentId = agent!.id;
  humanId = human!.id;
});

afterAll(async () => {
  await pool.end();
  await h.close();
});

async function logChange(field: string) {
  const [row] = await db
    .insert(changeLogs)
    .values({ entityType: "deal", entityId: crypto.randomUUID(), field })
    .returning();
  return row!;
}

it("stamps plain queries run inside an actor scope", async () => {
  const row = await runAsDbActor({ userId: agentId, viaClientId: "mcp-client" }, () =>
    logChange("a"),
  );
  expect(row.actorType).toBe("ai_agent");
  expect(row.actorLabel).toBe("agent-presales");
  expect(row.viaClientId).toBe("mcp-client");
});

it("stamps queries inside a transaction run in an actor scope", async () => {
  const row = await runAsDbActor({ userId: humanId, viaClientId: null }, () =>
    db.transaction(async (tx) => {
      const [r] = await tx
        .insert(changeLogs)
        .values({ entityType: "deal", entityId: crypto.randomUUID(), field: "b" })
        .returning();
      return r!;
    }),
  );
  expect(row.actorType).toBe("human");
  expect(row.actorLabel).toBe("Pool Human");
});

it("clears the actor on the shared connection once the scope ends", async () => {
  await runAsDbActor({ userId: agentId, viaClientId: "mcp-client" }, () => logChange("c"));
  const row = await logChange("d");
  expect(row.actorType).toBe("system");
  expect(row.viaClientId).toBeNull();
});

it("keeps concurrent scopes apart on a single connection", async () => {
  const [a, b] = await Promise.all([
    runAsDbActor({ userId: agentId, viaClientId: null }, () => logChange("e")),
    runAsDbActor({ userId: humanId, viaClientId: null }, () => logChange("f")),
  ]);
  expect(a.actorType).toBe("ai_agent");
  expect(b.actorType).toBe("human");
});

it("runs a lazy query builder returned from the scope as the scope's actor", async () => {
  const [row] = await runAsDbActor({ userId: agentId, viaClientId: null }, () =>
    db
      .insert(changeLogs)
      .values({ entityType: "deal", entityId: crypto.randomUUID(), field: "g" })
      .returning(),
  );
  expect(row!.actorType).toBe("ai_agent");
});
