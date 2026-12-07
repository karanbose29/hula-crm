import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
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
  return result.rows.map((r) => r.id);
}

describe.each([
  ["vendor onboarding person", () => w.vendorUserId],
  ["vendor onboarding agent", () => w.agentUserId],
])("as the %s", (_label, actor) => {
  it("gets not found for a buyer organization, person, deal, activity, note and lead by id", async () => {
    const found = await as(actor(), async () => ({
      org: await probe.db
        .select()
        .from(s.organizations)
        .where(eq(s.organizations.id, w.buyerOrgId)),
      person: await probe.db.select().from(s.persons).where(eq(s.persons.id, w.buyerPersonId)),
      deal: await probe.db.select().from(s.deals).where(eq(s.deals.id, w.buyerDealId)),
      activity: await probe.db
        .select()
        .from(s.activities)
        .where(eq(s.activities.id, w.buyerActivityId)),
      note: await probe.db.select().from(s.notes).where(eq(s.notes.id, w.buyerNoteId)),
      lead: await probe.db.select().from(s.leads).where(eq(s.leads.id, w.buyerLeadId)),
    }));
    expect(found).toEqual({ org: [], person: [], deal: [], activity: [], note: [], lead: [] });
  });

  it("lists only vendor records", async () => {
    const lists = await as(actor(), async () => ({
      organizations: await idsOf("organizations"),
      persons: await idsOf("persons"),
      deals: await idsOf("deals"),
      activities: await idsOf("activities"),
      notes: await idsOf("notes"),
      pipelines: await idsOf("pipelines"),
    }));
    expect(lists).toEqual({
      organizations: [w.vendorOrgId],
      persons: [w.vendorPersonId],
      deals: [w.vendorDealId],
      activities: [w.vendorActivityId],
      notes: [w.vendorNoteId],
      pipelines: [w.vendorPipelineId],
    });
  });

  it("finds no buyer through full-text search", async () => {
    const hits = await as(actor(), () =>
      probe.db.execute<{ id: string }>(
        sql`select id from persons where search_tsv @@ websearch_to_tsquery('simple', 'contact')`,
      ),
    );
    expect(hits.rows.map((r) => r.id)).toEqual([w.vendorPersonId]);
  });

  it("sees no buyer amounts in an aggregate report", async () => {
    const total = await as(actor(), () =>
      probe.db.execute<{ total: string | null; n: string }>(
        sql`select sum(value)::text as total, count(*)::text as n from deals`,
      ),
    );
    expect(total.rows[0]).toEqual({ total: null, n: "1" });
  });

  it("cannot reclassify a vendor organization as a buyer", async () => {
    const message = await failureMessage(
      as(actor(), () =>
        probe.db
          .update(s.organizations)
          .set({ recordType: "buyer" })
          .where(eq(s.organizations.id, w.vendorOrgId)),
      ),
    );
    expect(message).toContain("row-level security");
  });

  it("cannot put a deal in a buyer pipeline", async () => {
    const message = await failureMessage(
      as(actor(), () =>
        probe.db.insert(s.deals).values({
          title: "Sneaky",
          pipelineId: w.buyerPipelineId,
          stageId: w.buyerStageId,
          ownerId: actor(),
          visibilityLevel: "all",
        }),
      ),
    );
    expect(message).toContain("row-level security");
  });
});

describe("vendor workflow", () => {
  it("creates vendor companies and contacts by default and moves them through the pipeline", async () => {
    const created = await as(w.vendorUserId, async () => {
      const [org] = await probe.db
        .insert(s.organizations)
        .values({ name: "Factory Two", ownerId: w.vendorUserId, visibilityLevel: "all" })
        .returning();
      const [person] = await probe.db
        .insert(s.persons)
        .values({
          name: "Factory Two Owner",
          orgId: org!.id,
          ownerId: w.vendorUserId,
          visibilityLevel: "all",
        })
        .returning();
      const [deal] = await probe.db
        .insert(s.deals)
        .values({
          title: "Factory Two onboarding",
          pipelineId: w.vendorPipelineId,
          stageId: w.vendorStageIds.Invited!,
          orgId: org!.id,
          personId: person!.id,
          ownerId: w.vendorUserId,
          visibilityLevel: "all",
        })
        .returning();
      for (const stage of ["Started (draft)", "Submitted", "Under review", "Approved"]) {
        await probe.db
          .update(s.deals)
          .set({ stageId: w.vendorStageIds[stage]! })
          .where(eq(s.deals.id, deal!.id));
      }
      const [after] = await probe.db.select().from(s.deals).where(eq(s.deals.id, deal!.id));
      return { org: org!, person: person!, deal: after! };
    });
    expect(created.org.recordType).toBe("vendor");
    expect(created.person.recordType).toBe("vendor");
    expect(created.deal.status).toBe("won");
  });

  it("stops the agent moving a vendor deal into a closing stage", async () => {
    const message = await failureMessage(
      as(w.agentUserId, () =>
        probe.db
          .update(s.deals)
          .set({ stageId: w.vendorStageIds.Declined! })
          .where(eq(s.deals.id, w.vendorDealId)),
      ),
    );
    expect(message).toContain(ERROR_IDS.DEAL_AGENT_CLOSE_FORBIDDEN);
  });

  it("lets the agent move a vendor deal between open stages", async () => {
    await as(w.agentUserId, () =>
      probe.db
        .update(s.deals)
        .set({ stageId: w.vendorStageIds.Submitted! })
        .where(eq(s.deals.id, w.vendorDealId)),
    );
    const [deal] = await h.db.select().from(s.deals).where(eq(s.deals.id, w.vendorDealId));
    expect(deal!.stageId).toBe(w.vendorStageIds.Submitted);
    expect(deal!.status).toBe("open");
  });

  it("refuses a value on a vendor deal", async () => {
    const message = await failureMessage(
      h.db.update(s.deals).set({ value: "10.00" }).where(eq(s.deals.id, w.vendorDealId)),
    );
    expect(message).toContain(ERROR_IDS.DEAL_VENDOR_VALUE_FORBIDDEN);
  });

  it("refuses to link a buyer organization to a vendor deal", async () => {
    const message = await failureMessage(
      h.db.update(s.deals).set({ orgId: w.buyerOrgId }).where(eq(s.deals.id, w.vendorDealId)),
    );
    expect(message).toContain(ERROR_IDS.DEAL_VENDOR_LINK_FORBIDDEN);
  });
});

describe("notifications", () => {
  it("drops a notification to a vendor user about a buyer deal and keeps one about a vendor deal", async () => {
    await h.db.insert(s.notifications).values([
      { userId: w.vendorUserId, type: "mention", entityType: "deal", entityId: w.buyerDealId },
      { userId: w.vendorUserId, type: "mention", entityType: "deal", entityId: w.vendorDealId },
    ]);
    const kept = await h.db
      .select({ entityId: s.notifications.entityId })
      .from(s.notifications)
      .where(eq(s.notifications.userId, w.vendorUserId));
    expect(kept).toEqual([{ entityId: w.vendorDealId }]);
  });
});

describe("existing roles", () => {
  it.each([
    ["a regular user", () => w.buyerUserId],
    ["an admin", () => w.adminUserId],
  ])("%s still sees buyer, vendor and unclassified records", async (_label, actor) => {
    const orgs = await as(actor(), () => idsOf("organizations"));
    expect(orgs).toEqual(
      expect.arrayContaining([w.buyerOrgId, w.vendorOrgId, w.unclassifiedOrgId]),
    );
    const leads = await as(actor(), () => idsOf("leads"));
    expect(leads).toContain(w.buyerLeadId);
  });
});
