import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { deals, personPhoneIndex, persons, whatsappDeviceOwners } from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { ParsedWhatsappMessage } from "./evolutionPayload";

export const INSTANCE = "hula-test";
export const BUYER_PHONE = "+15551230000";

export async function seedPerson(db: Db, ownerId: string, name: string, e164: string | null) {
  const [p] = await db
    .insert(persons)
    .values({ name, ownerId, visibilityLevel: "all" })
    .returning();
  if (!p) throw new AppError(ERROR_IDS.DB_INSERT_FAILED, "no person");
  if (e164 !== null) {
    await db
      .insert(personPhoneIndex)
      .values({ personId: p.id, e164, sourceValue: e164 })
      .onConflictDoNothing();
  }
  return p;
}

export async function seedScenario(db: Db) {
  const owner = await seedUser(db, { name: "Owner Person", isAdmin: true });
  const buyer = await seedPerson(db, owner.id, "Buyer Contact", BUYER_PHONE);
  const pipe = await seedPipelineWithStages(db, ["A"]);
  const stageId = pipe.stages[0]?.id ?? "";
  const base = {
    pipelineId: pipe.pipeline.id,
    stageId,
    ownerId: owner.id,
    visibilityLevel: "all" as const,
    personId: buyer.id,
  };
  const [open] = await db
    .insert(deals)
    .values({ ...base, title: "Open deal" })
    .returning();
  await db.insert(deals).values({ ...base, title: "Won deal", status: "won", wonTime: new Date() });
  if (!open) throw new AppError(ERROR_IDS.DB_INSERT_FAILED, "no deal");
  return { owner, buyer, openDeal: open, pipeline: pipe };
}

export async function addDeviceOwner(db: Db, deviceSource: string, userId: string) {
  await db.insert(whatsappDeviceOwners).values({ instance: INSTANCE, deviceSource, userId });
}

export function message(over: Partial<ParsedWhatsappMessage> = {}): ParsedWhatsappMessage {
  return {
    instance: INSTANCE,
    externalId: `M-${Math.random().toString(36).slice(2)}`,
    fromMe: false,
    jid: "15551230000@s.whatsapp.net",
    e164: BUYER_PHONE,
    pushName: "Buyer",
    body: "Hello",
    mediaType: null,
    source: "android",
    occurredAt: new Date("2026-12-01T10:00:00Z"),
    rawSha256: "a".repeat(64),
    ...over,
  };
}
