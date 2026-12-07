export const WHATSAPP_EVENT_KINDS = [
  "message",
  "call_incoming",
  "call_missed",
  "call_rejected",
  "call_outgoing",
] as const;
export type WhatsappEventKind = (typeof WHATSAPP_EVENT_KINDS)[number];

export const WHATSAPP_DIRECTIONS = ["inbound", "outbound"] as const;
export type WhatsappDirection = (typeof WHATSAPP_DIRECTIONS)[number];

export const WHATSAPP_SENT_VIA = ["phone", "linked_device", "crm"] as const;
export type WhatsappSentVia = (typeof WHATSAPP_SENT_VIA)[number];

export const WHATSAPP_ATTRIBUTIONS = [
  "crm_sender",
  "device_owner",
  "claimed",
  "unidentified",
] as const;
export type WhatsappAttribution = (typeof WHATSAPP_ATTRIBUTIONS)[number];

export const WHATSAPP_MATCH_STATUSES = ["matched", "ambiguous", "unmatched"] as const;
export type WhatsappMatchStatus = (typeof WHATSAPP_MATCH_STATUSES)[number];

export const WHATSAPP_INBOUND_ACTOR_LABEL = "WhatsApp inbound";
export const WHATSAPP_MAX_MEDIA_BYTES = 26214400;
