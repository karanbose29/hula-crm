import { timingSafeEqual } from "node:crypto";
import { WHATSAPP_WEBHOOK_MAX_BYTES } from "@/constants/whatsapp";
import type { Db } from "@/db/client";
import { addDrop, type DropCounts } from "./dropCounts";
import { parseEvolutionWebhook } from "./evolutionPayload";
import { ingestWhatsappMessages } from "./ingest";

export interface WebhookRequest {
  expected: string;
  given: string | null;
  raw: string;
}

export interface WebhookOutcome {
  stored: number;
  dropped: DropCounts;
}

export type WebhookResponse =
  | { status: 200; body: WebhookOutcome }
  | { status: 400 | 401 | 404 | 413; body: { error: string } };

function tokenMatches(expected: string, given: string | null): boolean {
  if (given === null) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

function parseJson(raw: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(raw) as unknown };
  } catch {
    return { ok: false };
  }
}

export async function handleWhatsappWebhook(
  db: Db,
  req: WebhookRequest,
  signal: AbortSignal,
): Promise<WebhookResponse> {
  if (req.expected === "") return { status: 404, body: { error: "not found" } };
  if (!tokenMatches(req.expected, req.given)) {
    return { status: 401, body: { error: "unauthorized" } };
  }
  if (Buffer.byteLength(req.raw) > WHATSAPP_WEBHOOK_MAX_BYTES) {
    return { status: 413, body: { error: "too large" } };
  }
  const json = parseJson(req.raw);
  if (!json.ok) return { status: 400, body: { error: "invalid json" } };
  const parsed = parseEvolutionWebhook(json.value);
  if (!parsed.ok) return { status: 400, body: { error: parsed.error } };
  const outcome = await ingestWhatsappMessages(db, parsed.value.messages, signal);
  const dropped = parsed.value.dropped;
  if (outcome.skipped > 0) addDrop(dropped, "notContact", outcome.skipped);
  return { status: 200, body: { stored: outcome.stored, dropped } };
}
