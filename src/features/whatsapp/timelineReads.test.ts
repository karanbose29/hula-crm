import { describe, expect, it } from "vitest";
import { withTestDb } from "@/db/testing";
import { contactTimeline } from "@/features/contacts/contactTimeline";
import type { PermSetUser } from "@/features/permissions/effective";
import { ingestWhatsappMessages } from "./ingest";
import { message, seedScenario } from "./ingest.test-helpers";
import { listDealWhatsapp } from "./timelineReads";

const signal = new AbortController().signal;

function admin(id: string): PermSetUser {
  return { id, type: "admin", isActive: true, groupIds: new Set(), flags: new Set() };
}

describe("WhatsApp on timelines", () => {
  it("shows a contact's messages on their contact timeline", async () => {
    await withTestDb(async (db) => {
      const s = await seedScenario(db);
      await ingestWhatsappMessages(db, [message({ body: "Need samples" })], signal);
      const { items } = await contactTimeline(db, admin(s.owner.id), "person", s.buyer.id, signal);
      const wa = items.filter((i) => i.kind === "whatsapp");
      expect(wa).toHaveLength(1);
      expect(wa[0]?.kind === "whatsapp" && wa[0].message).toMatchObject({
        body: "Need samples",
        direction: "inbound",
      });
    });
  });

  it("lists messages linked to a deal, newest first", async () => {
    await withTestDb(async (db) => {
      const s = await seedScenario(db);
      await ingestWhatsappMessages(
        db,
        [
          message({ body: "First", occurredAt: new Date("2026-12-01T10:00:00Z") }),
          message({ body: "Second", occurredAt: new Date("2026-12-02T10:00:00Z") }),
        ],
        signal,
      );
      const r = await listDealWhatsapp(db, admin(s.owner.id), s.openDeal.id, signal);
      expect(r.map((m) => m.body)).toEqual(["Second", "First"]);
    });
  });
});
