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

export const WHATSAPP_PERSONAL_JID_SUFFIX = "@s.whatsapp.net";
export const WHATSAPP_EVENT_UPSERT = "messages.upsert";
export const WHATSAPP_EVENT_SET = "messages.set";
export const WHATSAPP_WEBHOOK_TOKEN_HEADER = "x-hula-webhook-token";
export const WHATSAPP_WEBHOOK_MAX_BYTES = 100 * 1024 * 1024;
export const WHATSAPP_TIMELINE_LIMIT = 200;
export const WHATSAPP_HISTORY_ID_PREFIX = "whatsapp:";
export const WHATSAPP_PHONE_SOURCES = ["android", "ios"] as const;
export const WHATSAPP_UNIDENTIFIED_SENDER_LABEL = "WhatsApp (unknown sender)";

export const WHATSAPP_SKIPPED_MESSAGE_TYPES = [
  "protocolMessage",
  "reactionMessage",
  "senderKeyDistributionMessage",
  "pollUpdateMessage",
  "editedMessage",
  "messageContextInfo",
] as const;

export const WHATSAPP_MEDIA_TYPES: Readonly<Record<string, string>> = {
  imageMessage: "image",
  videoMessage: "video",
  audioMessage: "audio",
  documentMessage: "document",
  documentWithCaptionMessage: "document",
  stickerMessage: "sticker",
  contactMessage: "contact",
  locationMessage: "location",
};

export const WHATSAPP_DROP_REASONS = [
  "group",
  "broadcast",
  "hiddenId",
  "invalidNumber",
  "ignoredType",
  "malformed",
  "notContact",
] as const;
export type WhatsappDropReason = (typeof WHATSAPP_DROP_REASONS)[number];
export const WHATSAPP_GROUP_JID_SUFFIX = "@g.us";
export const WHATSAPP_BROADCAST_JID_SUFFIX = "@broadcast";
export const WHATSAPP_HIDDEN_JID_SUFFIX = "@lid";
