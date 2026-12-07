import { afterAll, beforeAll, expect, it } from "vitest";
import { WHATSAPP_INBOUND_ACTOR_LABEL } from "@/constants/whatsapp";
import { makeTestDb, type TestDb } from "@/test/db";
import { users, whatsappEvents } from "./index";

let h: TestDb;
beforeAll(async () => {
  h = await makeTestDb();
});
afterAll(async () => {
  await h.close();
});

function baseEvent(externalId: string) {
  return {
    instance: "hula",
    externalId,
    kind: "message" as const,
    contactJid: "919876543210@s.whatsapp.net",
    contactE164: "+919876543210",
    matchStatus: "unmatched" as const,
    occurredAt: new Date(),
    rawPayloadSha256: "0".repeat(64),
  };
}

it("stores an inbound message as a system actor", async () => {
  const [row] = await h.db
    .insert(whatsappEvents)
    .values({
      ...baseEvent("in-1"),
      direction: "inbound",
      actorType: "system",
      actorLabel: WHATSAPP_INBOUND_ACTOR_LABEL,
    })
    .returning();
  expect(row!.direction).toBe("inbound");
});

it("stores an outbound phone message with no known sender as unidentified", async () => {
  const [row] = await h.db
    .insert(whatsappEvents)
    .values({
      ...baseEvent("out-1"),
      direction: "outbound",
      actorType: "human",
      actorLabel: "Unidentified sender",
      sentVia: "phone",
      attribution: "unidentified",
    })
    .returning();
  expect(row!.attribution).toBe("unidentified");
});

it("rejects an AI agent message that did not go through the CRM", async () => {
  const [agent] = await h.db
    .insert(users)
    .values({
      email: "agent-wa@test.com",
      name: "A",
      actorType: "ai_agent",
      actorLabel: "agent-sales",
    })
    .returning();
  await expect(
    h.db.insert(whatsappEvents).values({
      ...baseEvent("out-2"),
      direction: "outbound",
      actorType: "ai_agent",
      actorId: agent!.id,
      actorLabel: "agent-sales",
      sentVia: "phone",
      attribution: "device_owner",
    }),
  ).rejects.toThrow();
});

it("rejects a contact number that is not E.164", async () => {
  await expect(
    h.db.insert(whatsappEvents).values({
      ...baseEvent("in-2"),
      contactE164: "09876543210",
      direction: "inbound",
      actorType: "system",
      actorLabel: WHATSAPP_INBOUND_ACTOR_LABEL,
    }),
  ).rejects.toThrow();
});
