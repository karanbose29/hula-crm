import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { makeTestDb, type TestDb } from "@/test/db";
import { changeLogs, notes, users } from "./index";

let h: TestDb;
beforeAll(async () => {
  h = await makeTestDb();
});
afterAll(async () => {
  await h.close();
});

async function seedUser(email: string, extra: Partial<typeof users.$inferInsert> = {}) {
  const [u] = await h.db
    .insert(users)
    .values({ email, name: email, ...extra })
    .returning();
  return u!;
}

it("records system as the actor when no actor is set on the transaction", async () => {
  const [row] = await h.db
    .insert(changeLogs)
    .values({ entityType: "deal", entityId: crypto.randomUUID(), field: "title" })
    .returning();
  expect(row!.actorType).toBe("system");
  expect(row!.actorLabel).toBeNull();
});

it("stamps the transaction actor onto a note written by an AI agent", async () => {
  const agent = await seedUser("agent-sales@test.com", {
    actorType: "ai_agent",
    actorLabel: "agent-sales",
  });
  const note = await h.db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.actor_type', 'ai_agent', true)`);
    await tx.execute(sql`select set_config('app.actor_id', ${agent.id}, true)`);
    await tx.execute(sql`select set_config('app.actor_label', 'agent-sales', true)`);
    await tx.execute(sql`select set_config('app.via_client_id', 'client-1', true)`);
    const [n] = await tx
      .insert(notes)
      .values({ entityType: "deal", entityId: crypto.randomUUID(), body: "x", authorId: agent.id })
      .returning();
    return n!;
  });
  expect(note.actorType).toBe("ai_agent");
  expect(note.actorLabel).toBe("agent-sales");
  expect(note.viaClientId).toBe("client-1");
});

it("does not leak the actor past the end of the transaction", async () => {
  await h.db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.actor_type', 'human', true)`);
  });
  const [row] = await h.db
    .insert(changeLogs)
    .values({ entityType: "deal", entityId: crypto.randomUUID(), field: "value" })
    .returning();
  expect(row!.actorType).toBe("system");
});

it("rejects an AI agent user without an actor label", async () => {
  await expect(seedUser("nolabel@test.com", { actorType: "ai_agent" })).rejects.toThrow();
});

it("defaults a new user to a human actor", async () => {
  const u = await seedUser("human@test.com");
  expect(u.actorType).toBe("human");
});
