import { WHATSAPP_INBOUND_ACTOR_LABEL } from "@/constants/whatsapp";
import type { Db } from "@/db/client";
import { type NewWhatsappEvent, whatsappEvents } from "@/db/schema";
import type { ParsedWhatsappMessage } from "./evolutionPayload";
import { type ContactMatch, matchContact } from "./matchContact";
import { outboundActor } from "./outboundActor";

export interface IngestOutcome {
  stored: number;
  skipped: number;
}

async function actorColumns(
  db: Db,
  m: ParsedWhatsappMessage,
  signal: AbortSignal,
): Promise<Partial<NewWhatsappEvent>> {
  if (!m.fromMe) {
    return { direction: "inbound", actorType: "system", actorLabel: WHATSAPP_INBOUND_ACTOR_LABEL };
  }
  const actor = await outboundActor(db, m.instance, m.source, signal);
  return { direction: "outbound", actorType: "human", ...actor };
}

async function insertOne(
  db: Db,
  m: ParsedWhatsappMessage,
  match: ContactMatch,
  signal: AbortSignal,
): Promise<boolean> {
  const actor = await actorColumns(db, m, signal);
  const inserted = await db
    .insert(whatsappEvents)
    .values({
      instance: m.instance,
      externalId: m.externalId,
      kind: "message",
      direction: "inbound",
      contactE164: m.e164,
      contactJid: m.jid,
      pushName: m.pushName,
      body: m.body,
      mediaType: m.mediaType,
      personId: match.personId,
      dealIds: match.dealIds,
      matchStatus: match.status,
      occurredAt: m.occurredAt,
      actorType: "system",
      actorLabel: WHATSAPP_INBOUND_ACTOR_LABEL,
      rawPayloadSha256: m.rawSha256,
      ...actor,
    })
    .onConflictDoNothing()
    .returning({ id: whatsappEvents.id });
  signal.throwIfAborted();
  return inserted.length > 0;
}

export async function ingestWhatsappMessages(
  db: Db,
  messages: ParsedWhatsappMessage[],
  signal: AbortSignal,
): Promise<IngestOutcome> {
  const outcome: IngestOutcome = { stored: 0, skipped: 0 };
  for (const m of messages) {
    signal.throwIfAborted();
    const match = await matchContact(db, m.e164, signal);
    if (match === null) {
      outcome.skipped += 1;
      continue;
    }
    if (await insertOne(db, m, match, signal)) outcome.stored += 1;
  }
  return outcome;
}
