import { arrayContains, desc, eq, type SQL } from "drizzle-orm";
import { WHATSAPP_TIMELINE_LIMIT } from "@/constants/whatsapp";
import type { Db } from "@/db/client";
import { whatsappEvents } from "@/db/schema";
import { toRefActor } from "@/features/contacts/actorAdapters";
import type { PermSetUser } from "@/features/permissions/effective";
import { assertReferenceVisible } from "@/features/permissions/referenceCheck";
import type { WhatsappTimelineMessage } from "@/types/whatsapp";

const COLUMNS = {
  id: whatsappEvents.id,
  direction: whatsappEvents.direction,
  body: whatsappEvents.body,
  mediaType: whatsappEvents.mediaType,
  occurredAt: whatsappEvents.occurredAt,
  actorLabel: whatsappEvents.actorLabel,
  pushName: whatsappEvents.pushName,
  sentVia: whatsappEvents.sentVia,
};

async function listWhere(
  db: Db,
  where: SQL,
  signal: AbortSignal,
): Promise<WhatsappTimelineMessage[]> {
  const rows = await db
    .select(COLUMNS)
    .from(whatsappEvents)
    .where(where)
    .orderBy(desc(whatsappEvents.occurredAt))
    .limit(WHATSAPP_TIMELINE_LIMIT);
  signal.throwIfAborted();
  return rows;
}

export function listPersonWhatsapp(
  db: Db,
  personId: string,
  signal: AbortSignal,
): Promise<WhatsappTimelineMessage[]> {
  return listWhere(db, eq(whatsappEvents.personId, personId), signal);
}

export async function listDealWhatsapp(
  db: Db,
  actor: PermSetUser,
  dealId: string,
  signal: AbortSignal,
): Promise<WhatsappTimelineMessage[]> {
  const visible = await assertReferenceVisible(
    db,
    toRefActor(actor),
    { kind: "deal", id: dealId },
    signal,
  );
  if (!visible.ok) return [];
  return listWhere(db, arrayContains(whatsappEvents.dealIds, [dealId]), signal);
}
