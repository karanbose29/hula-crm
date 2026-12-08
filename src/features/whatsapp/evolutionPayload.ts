import { createHash } from "node:crypto";
import { z } from "zod";
import {
  WHATSAPP_BROADCAST_JID_SUFFIX,
  WHATSAPP_EVENT_SET,
  WHATSAPP_EVENT_UPSERT,
  WHATSAPP_GROUP_JID_SUFFIX,
  WHATSAPP_HIDDEN_JID_SUFFIX,
  WHATSAPP_MEDIA_TYPES,
  WHATSAPP_SKIPPED_MESSAGE_TYPES,
  type WhatsappDropReason,
} from "@/constants/whatsapp";
import { err, ok, type Result } from "@/types/result";
import { addDrop, type DropCounts } from "./dropCounts";
import { jidToE164 } from "./jid";
import { messageContent } from "./messageContent";

export interface ParsedWhatsappMessage {
  instance: string;
  externalId: string;
  fromMe: boolean;
  jid: string;
  e164: string;
  pushName: string | null;
  body: string | null;
  mediaType: string | null;
  source: string | null;
  occurredAt: Date;
  rawSha256: string;
}

export interface ParsedWebhook {
  messages: ParsedWhatsappMessage[];
  dropped: DropCounts;
}

const envelopeSchema = z.object({
  event: z.string().min(1),
  instance: z.string().min(1),
  data: z.unknown(),
});

function longToNumber(value: unknown): unknown {
  const long = z.object({ low: z.number(), high: z.number() }).safeParse(value);
  return long.success ? long.data.high * 2 ** 32 + (long.data.low >>> 0) : value;
}

const messageSchema = z.object({
  key: z.object({
    remoteJid: z.string(),
    remoteJidAlt: z.string().nullish(),
    senderPn: z.string().nullish(),
    fromMe: z.boolean().default(false),
    id: z.string().min(1),
  }),
  pushName: z.string().nullish(),
  message: z.record(z.string(), z.unknown()).nullish(),
  messageType: z.string().nullish(),
  messageTimestamp: z.preprocess(longToNumber, z.coerce.number().int().nonnegative()),
  source: z.string().nullish(),
});

type RawMessage = z.infer<typeof messageSchema>;

const SKIPPED = new Set<string>(WHATSAPP_SKIPPED_MESSAGE_TYPES);

function normaliseEvent(event: string): string {
  return event.toLowerCase().replaceAll("_", ".");
}

function historyItems(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  const wrapped = z.object({ messages: z.array(z.unknown()) }).safeParse(data);
  return wrapped.success ? wrapped.data.messages : [];
}

function contactNumber(m: RawMessage): { jid: string; e164: string } | null {
  for (const jid of [m.key.remoteJid, m.key.remoteJidAlt, m.key.senderPn]) {
    if (jid == null) continue;
    const e164 = jidToE164(jid);
    if (e164 !== null) return { jid: m.key.remoteJid, e164 };
  }
  return null;
}

function unmatchedReason(jid: string): WhatsappDropReason {
  if (jid.endsWith(WHATSAPP_GROUP_JID_SUFFIX)) return "group";
  if (jid.endsWith(WHATSAPP_BROADCAST_JID_SUFFIX)) return "broadcast";
  if (jid.endsWith(WHATSAPP_HIDDEN_JID_SUFFIX)) return "hiddenId";
  return "invalidNumber";
}

function messageKind(m: RawMessage): string | null {
  if (m.messageType != null) return m.messageType;
  const keys = Object.keys(m.message ?? {});
  return keys[0] ?? null;
}

function toParsed(instance: string, raw: unknown): ParsedWhatsappMessage | WhatsappDropReason {
  const parsed = messageSchema.safeParse(raw);
  if (!parsed.success) return "malformed";
  const m = parsed.data;
  const kind = messageKind(m);
  if (kind !== null && SKIPPED.has(kind)) return "ignoredType";
  const contact = contactNumber(m);
  if (contact === null) return unmatchedReason(m.key.remoteJid);
  const content = messageContent(m.message ?? {});
  return {
    instance,
    externalId: m.key.id,
    fromMe: m.key.fromMe,
    jid: contact.jid,
    e164: contact.e164,
    pushName: m.pushName ?? null,
    body: content.body,
    mediaType: content.mediaType ?? (kind === null ? null : (WHATSAPP_MEDIA_TYPES[kind] ?? null)),
    source: m.source ?? null,
    occurredAt: new Date(m.messageTimestamp * 1000),
    rawSha256: createHash("sha256").update(JSON.stringify(raw)).digest("hex"),
  };
}

export function parseEvolutionWebhook(body: unknown): Result<ParsedWebhook, string> {
  const envelope = envelopeSchema.safeParse(body);
  if (!envelope.success) return err("not an Evolution webhook");
  const { instance, data } = envelope.data;
  const event = normaliseEvent(envelope.data.event);
  let items: unknown[] = [];
  if (event === WHATSAPP_EVENT_UPSERT) items = Array.isArray(data) ? data : [data];
  else if (event === WHATSAPP_EVENT_SET) items = historyItems(data);
  const out: ParsedWebhook = { messages: [], dropped: {} };
  for (const item of items) {
    const parsed = toParsed(instance, item);
    if (typeof parsed === "string") addDrop(out.dropped, parsed);
    else out.messages.push(parsed);
  }
  return ok(out);
}
