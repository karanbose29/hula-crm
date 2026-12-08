import type { WhatsappDirection, WhatsappSentVia } from "@/constants/whatsapp";

export interface WhatsappTimelineMessage {
  id: string;
  direction: WhatsappDirection;
  body: string | null;
  mediaType: string | null;
  occurredAt: Date;
  actorLabel: string;
  pushName: string | null;
  sentVia: WhatsappSentVia | null;
}
