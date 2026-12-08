import { describe, expect, it } from "vitest";
import { WHATSAPP_INBOUND_ACTOR_LABEL } from "@/constants/whatsapp";
import { whatsappEvents } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { ingestWhatsappMessages } from "./ingest";
import {
  addDeviceOwner,
  BUYER_PHONE,
  message,
  seedPerson,
  seedScenario,
} from "./ingest.test-helpers";

const signal = new AbortController().signal;

describe("ingestWhatsappMessages", () => {
  it("stores an inbound message on the matched contact and their open deals", async () => {
    await withTestDb(async (db) => {
      const s = await seedScenario(db);
      const r = await ingestWhatsappMessages(db, [message()], signal);
      expect(r).toEqual({ stored: 1, skipped: 0 });
      const [row] = await db.select().from(whatsappEvents);
      expect(row).toMatchObject({
        personId: s.buyer.id,
        dealIds: [s.openDeal.id],
        matchStatus: "matched",
        direction: "inbound",
        kind: "message",
        actorType: "system",
        actorId: null,
        actorLabel: WHATSAPP_INBOUND_ACTOR_LABEL,
        contactE164: BUYER_PHONE,
        body: "Hello",
      });
    });
  });

  it("never stores a message from a number that is not a CRM contact", async () => {
    await withTestDb(async (db) => {
      await seedScenario(db);
      const r = await ingestWhatsappMessages(
        db,
        [message({ e164: "+15559990000", jid: "15559990000@s.whatsapp.net" })],
        signal,
      );
      expect(r).toEqual({ stored: 0, skipped: 1 });
      expect(await db.select().from(whatsappEvents)).toEqual([]);
    });
  });

  it("stores a number shared by two contacts as ambiguous with no contact", async () => {
    await withTestDb(async (db) => {
      const s = await seedScenario(db);
      await seedPerson(db, s.owner.id, "Second Contact", BUYER_PHONE);
      await ingestWhatsappMessages(db, [message()], signal);
      const [row] = await db.select().from(whatsappEvents);
      expect(row).toMatchObject({ personId: null, matchStatus: "ambiguous", dealIds: [] });
    });
  });

  it("credits a message sent from the phone to the device owner", async () => {
    await withTestDb(async (db) => {
      const s = await seedScenario(db);
      await addDeviceOwner(db, "phone", s.owner.id);
      await ingestWhatsappMessages(db, [message({ fromMe: true, source: "ios" })], signal);
      const [row] = await db.select().from(whatsappEvents);
      expect(row).toMatchObject({
        direction: "outbound",
        sentVia: "phone",
        attribution: "device_owner",
        actorType: "human",
        actorId: s.owner.id,
        actorLabel: "Owner Person",
        deviceSource: "phone",
      });
    });
  });

  it("marks a sent message unidentified when no device owner is set", async () => {
    await withTestDb(async (db) => {
      await seedScenario(db);
      await ingestWhatsappMessages(db, [message({ fromMe: true, source: "web" })], signal);
      const [row] = await db.select().from(whatsappEvents);
      expect(row).toMatchObject({
        sentVia: "linked_device",
        attribution: "unidentified",
        actorType: "human",
        actorId: null,
      });
    });
  });

  it("stores a redelivered message once", async () => {
    await withTestDb(async (db) => {
      await seedScenario(db);
      const m = message();
      await ingestWhatsappMessages(db, [m], signal);
      const again = await ingestWhatsappMessages(db, [m, m], signal);
      expect(again.stored).toBe(0);
      expect(await db.select().from(whatsappEvents)).toHaveLength(1);
    });
  });
});
