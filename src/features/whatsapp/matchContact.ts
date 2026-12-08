import { and, eq, inArray } from "drizzle-orm";
import type { WhatsappMatchStatus } from "@/constants/whatsapp";
import type { Db } from "@/db/client";
import { deals, personPhoneIndex } from "@/db/schema";

export interface ContactMatch {
  status: WhatsappMatchStatus;
  personId: string | null;
  dealIds: string[];
}

export async function matchContact(
  db: Db,
  e164: string,
  signal: AbortSignal,
): Promise<ContactMatch | null> {
  const rows = await db
    .selectDistinct({ personId: personPhoneIndex.personId })
    .from(personPhoneIndex)
    .where(eq(personPhoneIndex.e164, e164));
  signal.throwIfAborted();
  if (rows.length === 0) return null;
  const only = rows.length === 1 ? rows[0] : undefined;
  if (only === undefined) return { status: "ambiguous", personId: null, dealIds: [] };
  const open = await db
    .select({ id: deals.id })
    .from(deals)
    .where(and(inArray(deals.personId, [only.personId]), eq(deals.status, "open")));
  signal.throwIfAborted();
  return { status: "matched", personId: only.personId, dealIds: open.map((d) => d.id) };
}
