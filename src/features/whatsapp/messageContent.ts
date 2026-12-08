import { WHATSAPP_MEDIA_TYPES } from "@/constants/whatsapp";

export interface MessageContent {
  body: string | null;
  mediaType: string | null;
}

const TEXT_FIELDS = ["text", "caption", "fileName", "displayName", "name"] as const;

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function firstText(record: Record<string, unknown>): string | null {
  for (const field of TEXT_FIELDS) {
    const value = record[field];
    if (typeof value === "string" && value.trim() !== "") return value;
  }
  return null;
}

export function messageContent(message: Record<string, unknown>): MessageContent {
  const conversation = message.conversation;
  if (typeof conversation === "string" && conversation !== "") {
    return { body: conversation, mediaType: null };
  }
  for (const [key, value] of Object.entries(message)) {
    const inner = asRecord(value);
    if (inner === null) continue;
    const nested = asRecord(asRecord(inner.message)?.documentMessage);
    const text = firstText(nested ?? inner);
    const mediaType = WHATSAPP_MEDIA_TYPES[key] ?? null;
    if (text !== null || mediaType !== null) return { body: text, mediaType };
  }
  return { body: null, mediaType: null };
}
