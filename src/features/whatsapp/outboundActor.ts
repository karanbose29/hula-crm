import { and, eq } from "drizzle-orm";
import {
  WHATSAPP_PHONE_SOURCES,
  WHATSAPP_UNIDENTIFIED_SENDER_LABEL,
  type WhatsappAttribution,
  type WhatsappSentVia,
} from "@/constants/whatsapp";
import type { Db } from "@/db/client";
import { users, whatsappDeviceOwners } from "@/db/schema";

export interface OutboundActor {
  sentVia: WhatsappSentVia;
  deviceSource: WhatsappSentVia;
  attribution: WhatsappAttribution;
  actorId: string | null;
  actorLabel: string;
}

const PHONE_SOURCES = new Set<string>(WHATSAPP_PHONE_SOURCES);

export function sentViaFor(source: string | null): WhatsappSentVia {
  return source !== null && PHONE_SOURCES.has(source) ? "phone" : "linked_device";
}

export async function outboundActor(
  db: Db,
  instance: string,
  source: string | null,
  signal: AbortSignal,
): Promise<OutboundActor> {
  const sentVia = sentViaFor(source);
  const [owner] = await db
    .select({ id: users.id, name: users.name })
    .from(whatsappDeviceOwners)
    .innerJoin(users, eq(users.id, whatsappDeviceOwners.userId))
    .where(
      and(
        eq(whatsappDeviceOwners.instance, instance),
        eq(whatsappDeviceOwners.deviceSource, sentVia),
      ),
    )
    .limit(1);
  signal.throwIfAborted();
  if (owner === undefined) {
    return {
      sentVia,
      deviceSource: sentVia,
      attribution: "unidentified",
      actorId: null,
      actorLabel: WHATSAPP_UNIDENTIFIED_SENDER_LABEL,
    };
  }
  return {
    sentVia,
    deviceSource: sentVia,
    attribution: "device_owner",
    actorId: owner.id,
    actorLabel: owner.name,
  };
}
