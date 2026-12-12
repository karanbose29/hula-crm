import { describe, expect, it } from "vitest";
import { whatsappEvents } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedScenario } from "./ingest.test-helpers";
import { handleWhatsappWebhook } from "./webhook";

const TOKEN = "t".repeat(40);
const signal = new AbortController().signal;

function body(id = "W1", remoteJid = "15551230000@s.whatsapp.net") {
  return JSON.stringify({
    event: "messages.upsert",
    instance: "hula-test",
    data: {
      key: { remoteJid, fromMe: false, id },
      message: { conversation: "From the webhook" },
      messageTimestamp: 1796000000,
    },
  });
}

describe("handleWhatsappWebhook", () => {
  it("is switched off when no token is configured", async () => {
    await withTestDb(async (db) => {
      const r = await handleWhatsappWebhook(
        db,
        { expected: "", given: TOKEN, raw: body() },
        signal,
      );
      expect(r.status).toBe(404);
    });
  });

  it("refuses a missing or wrong token", async () => {
    await withTestDb(async (db) => {
      const wrong = await handleWhatsappWebhook(
        db,
        { expected: TOKEN, given: "x".repeat(40), raw: body() },
        signal,
      );
      const missing = await handleWhatsappWebhook(
        db,
        { expected: TOKEN, given: null, raw: body() },
        signal,
      );
      expect([wrong.status, missing.status]).toEqual([401, 401]);
      expect(await db.select().from(whatsappEvents)).toEqual([]);
    });
  });

  it("refuses a body that is not JSON or not a webhook", async () => {
    await withTestDb(async (db) => {
      const notJson = await handleWhatsappWebhook(
        db,
        { expected: TOKEN, given: TOKEN, raw: "{" },
        signal,
      );
      const notWebhook = await handleWhatsappWebhook(
        db,
        { expected: TOKEN, given: TOKEN, raw: "{}" },
        signal,
      );
      expect([notJson.status, notWebhook.status]).toEqual([400, 400]);
    });
  });

  it("refuses an oversized body", async () => {
    await withTestDb(async (db) => {
      const r = await handleWhatsappWebhook(
        db,
        { expected: TOKEN, given: TOKEN, raw: "x".repeat(101 * 1024 * 1024) },
        signal,
      );
      expect(r.status).toBe(413);
    });
  });

  it("reads a full-history batch of 60 MB instead of refusing it", async () => {
    await withTestDb(async (db) => {
      const r = await handleWhatsappWebhook(
        db,
        { expected: TOKEN, given: TOKEN, raw: "x".repeat(60 * 1024 * 1024) },
        signal,
      );
      expect(r.status).toBe(400);
    });
  });

  it("stores a matched message and reports the counts", async () => {
    await withTestDb(async (db) => {
      await seedScenario(db);
      const r = await handleWhatsappWebhook(
        db,
        { expected: TOKEN, given: TOKEN, raw: body() },
        signal,
      );
      expect(r).toEqual({ status: 200, body: { stored: 1, dropped: {} } });
    });
  });

  it("counts a message from someone who is not a contact as dropped", async () => {
    await withTestDb(async (db) => {
      await seedScenario(db);
      const r = await handleWhatsappWebhook(
        db,
        { expected: TOKEN, given: TOKEN, raw: body("W2", "15559990000@s.whatsapp.net") },
        signal,
      );
      expect(r).toEqual({ status: 200, body: { stored: 0, dropped: { notContact: 1 } } });
    });
  });
});
