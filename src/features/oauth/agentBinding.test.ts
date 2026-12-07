import { expect, test } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { oauthClients } from "@/db/schema/oauth";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { resolveTokenSubject } from "./agentBinding";

const redirectUris = ["https://agent.example.com/callback"];

test("a plain client issues tokens for the person who consented", async () => {
  await withTestDb(async (db) => {
    const signal = AbortSignal.timeout(5_000);
    const human = await seedUser(db);
    await db.insert(oauthClients).values({ id: "plain", name: "Plain", redirectUris });
    const subject = await resolveTokenSubject(db, "plain", human.id, signal);
    expect(subject).toEqual({ ok: true, value: { userId: human.id, approvedByUserId: null } });
  });
});

test("an agent-bound client issues tokens for the agent and records the approving admin", async () => {
  await withTestDb(async (db) => {
    const signal = AbortSignal.timeout(5_000);
    const admin = await seedUser(db, { isAdmin: true });
    const agent = await seedUser(db, { actorType: "ai_agent", actorLabel: "agent-presales" });
    await db
      .insert(oauthClients)
      .values({ id: "presales", name: "Presales", redirectUris, agentUserId: agent.id });
    const subject = await resolveTokenSubject(db, "presales", admin.id, signal);
    expect(subject).toEqual({ ok: true, value: { userId: agent.id, approvedByUserId: admin.id } });
  });
});

test("only an admin can approve an agent-bound client", async () => {
  await withTestDb(async (db) => {
    const signal = AbortSignal.timeout(5_000);
    const member = await seedUser(db);
    const agent = await seedUser(db, { actorType: "ai_agent", actorLabel: "agent-sales" });
    await db
      .insert(oauthClients)
      .values({ id: "sales", name: "Sales", redirectUris, agentUserId: agent.id });
    const subject = await resolveTokenSubject(db, "sales", member.id, signal);
    expect(subject.ok).toBe(false);
    if (!subject.ok) expect(subject.error.id).toBe(ERROR_IDS.OAUTH_AGENT_CONSENT_FORBIDDEN);
  });
});

test("a client bound to a deactivated or human user is refused", async () => {
  await withTestDb(async (db) => {
    const signal = AbortSignal.timeout(5_000);
    const admin = await seedUser(db, { isAdmin: true });
    const notAgent = await seedUser(db);
    await db
      .insert(oauthClients)
      .values({ id: "wrong", name: "Wrong", redirectUris, agentUserId: notAgent.id });
    const subject = await resolveTokenSubject(db, "wrong", admin.id, signal);
    expect(subject.ok).toBe(false);
    if (!subject.ok) expect(subject.error.id).toBe(ERROR_IDS.OAUTH_AGENT_CONSENT_FORBIDDEN);
  });
});
