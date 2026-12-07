import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runAsDbActor } from "@/db/actorPool";
import * as s from "@/db/schema";
import { makeTestDb, type TestDb } from "@/test/db";
import { makeRlsProbe, type RlsProbe } from "@/test/rlsProbe";
import { seedVendorWorld, type VendorWorld } from "./fixtures.test-helpers";

let h: TestDb;
let probe: RlsProbe;
let w: VendorWorld;

beforeAll(async () => {
  h = await makeTestDb();
  w = await seedVendorWorld(h);
  probe = await makeRlsProbe(h);
});

afterAll(async () => {
  await probe.close();
  await h.close();
});

const as = <T>(userId: string, fn: () => Promise<T>) =>
  runAsDbActor({ userId, viaClientId: null }, fn);

async function failureMessage(work: Promise<unknown>): Promise<string> {
  try {
    await work;
    return "";
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    return cause instanceof Error ? cause.message : String(cause);
  }
}

async function idsOf(table: string): Promise<string[]> {
  const result = await probe.db.execute<{ id: string }>(sql.raw(`select id from "${table}"`));
  return result.rows.map((r) => r.id).sort();
}

describe.each([
  ["sales person", () => w.buyerUserId],
  ["sales agent", () => w.salesAgentUserId],
])("as the %s", (_label, actor) => {
  it("gets not found for a vendor organization, person, deal, activity and note by id", async () => {
    const found = await as(actor(), async () => ({
      org: await probe.db
        .select()
        .from(s.organizations)
        .where(eq(s.organizations.id, w.vendorOrgId)),
      person: await probe.db.select().from(s.persons).where(eq(s.persons.id, w.vendorPersonId)),
      deal: await probe.db.select().from(s.deals).where(eq(s.deals.id, w.vendorDealId)),
      activity: await probe.db
        .select()
        .from(s.activities)
        .where(eq(s.activities.id, w.vendorActivityId)),
      note: await probe.db.select().from(s.notes).where(eq(s.notes.id, w.vendorNoteId)),
    }));
    expect(found).toEqual({ org: [], person: [], deal: [], activity: [], note: [] });
  });

  it("lists buyer and unclassified records, leads and buyer pipelines, never vendor ones", async () => {
    const lists = await as(actor(), async () => ({
      organizations: await idsOf("organizations"),
      persons: await idsOf("persons"),
      deals: await idsOf("deals"),
      activities: await idsOf("activities"),
      notes: await idsOf("notes"),
      pipelines: await idsOf("pipelines"),
      leads: await idsOf("leads"),
    }));
    expect(lists).toEqual({
      organizations: [w.buyerOrgId, w.unclassifiedOrgId].sort(),
      persons: [w.buyerPersonId],
      deals: [w.buyerDealId],
      activities: [w.buyerActivityId],
      notes: [w.buyerNoteId],
      pipelines: [w.buyerPipelineId],
      leads: [w.buyerLeadId],
    });
  });

  it("finds no vendor through full-text search", async () => {
    const hits = await as(actor(), () =>
      probe.db.execute<{ id: string }>(
        sql`select id from persons where search_tsv @@ websearch_to_tsquery('simple', 'contact')`,
      ),
    );
    expect(hits.rows.map((r) => r.id)).toEqual([w.buyerPersonId]);
  });

  it("cannot mark a company as a vendor", async () => {
    const message = await failureMessage(
      as(actor(), () =>
        probe.db
          .update(s.organizations)
          .set({ recordType: "vendor" })
          .where(eq(s.organizations.id, w.buyerOrgId)),
      ),
    );
    expect(message).toContain("row-level security");
  });

  it("cannot put a deal in the vendor onboarding pipeline", async () => {
    const message = await failureMessage(
      as(actor(), () =>
        probe.db.insert(s.deals).values({
          title: "Sneaky",
          pipelineId: w.vendorPipelineId,
          stageId: w.vendorStageIds.Invited ?? "",
          ownerId: actor(),
          visibilityLevel: "all",
        }),
      ),
    );
    expect(message).toContain("row-level security");
  });
});

describe("sales workflow", () => {
  it("creates buyer companies by default", async () => {
    const [org] = await as(w.buyerUserId, () =>
      probe.db
        .insert(s.organizations)
        .values({ name: "Brand Two", ownerId: w.buyerUserId, visibilityLevel: "all" })
        .returning(),
    );
    expect(org?.recordType).toBe("buyer");
  });

  it("drops a notification to a sales user about a vendor deal and keeps one about a buyer deal", async () => {
    await h.db.insert(s.notifications).values([
      { userId: w.buyerUserId, type: "mention", entityType: "deal", entityId: w.vendorDealId },
      { userId: w.buyerUserId, type: "mention", entityType: "deal", entityId: w.buyerDealId },
    ]);
    const kept = await h.db
      .select({ entityId: s.notifications.entityId })
      .from(s.notifications)
      .where(eq(s.notifications.userId, w.buyerUserId));
    expect(kept).toEqual([{ entityId: w.buyerDealId }]);
  });
});

describe("an actor id with no user", () => {
  it("sees nothing", async () => {
    const orgs = await as("00000000-0000-4000-8000-000000000000", () => idsOf("organizations"));
    expect(orgs).toEqual([]);
  });
});
