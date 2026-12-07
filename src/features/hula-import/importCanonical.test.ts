import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import * as s from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb, type TestDb } from "@/test/db";
import { DEALS, recordTypeRows, writeCanonicalFixture } from "./fixtures.test-helpers";
import { importCanonical } from "./importCanonical";

let h: TestDb;
let adminId: string;
let patId: string;

beforeAll(async () => {
  h = await makeTestDb();
  adminId = (
    await seedUser(h.db, { email: "admin@hula.example.test", name: "Admin", isAdmin: true })
  ).id;
  patId = (await seedUser(h.db, { email: "pat@hula.example.test", name: "Pat Owner" })).id;
});

afterAll(async () => {
  await h.close();
});

const signal = () => AbortSignal.timeout(60_000);

async function run(apply: boolean, over: Parameters<typeof writeCanonicalFixture>[0] = {}) {
  const f = await writeCanonicalFixture(over);
  return importCanonical(h.db, { ...f, runAsEmail: "admin@hula.example.test", apply }, signal());
}

async function count(table: string): Promise<number> {
  const r = await h.db.execute<{ n: string }>(
    sql.raw(`select count(*)::text as n from "${table}"`),
  );
  return Number(r.rows[0]?.n ?? 0);
}

async function dealByTitle(title: string) {
  const [d] = await h.db.select().from(s.deals).where(eq(s.deals.title, title));
  if (d === undefined) throw new TypeError(`deal ${title} missing`);
  return d;
}

describe("dry run", () => {
  it("reports counts and writes nothing", async () => {
    const result = await run(false);
    if (!result.ok) throw result.error;
    expect(result.value.applied).toBe(false);
    expect(result.value.counts).toMatchObject({
      organizations: 3,
      persons: 3,
      deals: 6,
      notes: 2,
      activities: 3,
      stageHistory: 1,
    });
    expect(result.value.skipped).toMatchObject({
      notesWithoutParent: 1,
      stageHistoryWithoutDeal: 1,
    });
    expect(result.value.unmappedOwners).toEqual({ "Unknown Person": 1 });
    expect(await count("organizations")).toBe(0);
  });
});

describe("apply", () => {
  beforeAll(async () => {
    const result = await run(true);
    if (!result.ok) throw result.error;
    expect(result.value.applied).toBe(true);
  });

  it("imports companies with their side, owner, labels and dates", async () => {
    const orgs = await h.db.select().from(s.organizations);
    const byName = new Map(orgs.map((o) => [o.name, o]));
    expect(byName.get("Brand A")).toMatchObject({
      recordType: "buyer",
      ownerId: patId,
      labels: ["Warm lead"],
      domain: "branda.example.test",
    });
    expect(byName.get("Brand A")?.createdAt.toISOString()).toBe("2024-03-05T10:11:12.000Z");
    expect(byName.get("Mill B")).toMatchObject({ recordType: "vendor", ownerId: adminId });
    expect(byName.get("Unnamed organization")?.recordType).toBe("buyer");
  });

  it("imports contacts with emails, phones, company link and Bigin fields", async () => {
    const [ana] = await h.db.select().from(s.persons).where(eq(s.persons.name, "Ana Buyer"));
    expect(ana?.emails.map((e) => e.value)).toEqual([
      "ana@brand.example.test",
      "ana2@brand.example.test",
    ]);
    expect(ana?.phones.map((p) => p.value)).toEqual(["+14155550100"]);
    expect(ana?.customFields).toMatchObject({
      contact_type: "Brand",
      lead_source: "Email - Inbound",
      job_title: "Buyer",
    });
    const [org] = await h.db
      .select()
      .from(s.organizations)
      .where(eq(s.organizations.id, ana?.orgId ?? ""));
    expect(org?.name).toBe("Brand A");
    const phones = await h.db
      .select()
      .from(s.personPhoneIndex)
      .where(eq(s.personPhoneIndex.personId, ana?.id ?? ""));
    expect(phones.map((p) => p.e164)).toEqual(["+14155550100"]);
    const [lee] = await h.db.select().from(s.persons).where(eq(s.persons.name, "Lee Loose"));
    expect(lee?.labels).toEqual(expect.arrayContaining(["needs_enrichment", "no_company"]));
    expect(lee?.phones.map((p) => p.value)).toEqual(["0044 20 7946 0000"]);
    const [sam] = await h.db.select().from(s.persons).where(eq(s.persons.name, "Sam Supplier"));
    expect(sam?.recordType).toBe("vendor");
  });

  it("imports deals with status, value, labels and pipelines", async () => {
    const open = await dealByTitle("Brand A order");
    expect(open).toMatchObject({
      status: "open",
      value: "1000.00",
      expectedCloseDate: "2025-01-31",
    });
    expect(open.labels).toEqual(["USA", "Streetwear"]);
    expect(open.customFields).toMatchObject({
      region: "United States",
      sub_pipeline: "Sales Pipeline Standard",
    });
    const [pipeline] = await h.db
      .select()
      .from(s.pipelines)
      .where(eq(s.pipelines.id, open.pipelineId));
    expect(pipeline).toMatchObject({ name: "Sales", recordType: "buyer" });
    const won = await dealByTitle("Brand A reorder");
    expect(won.status).toBe("won");
    expect(won.wonTime?.toISOString()).toBe("2024-06-01T09:00:00.000Z");
    expect(won.labels).toContain("recovered-won");
    expect(await dealByTitle("Brand A sample")).toMatchObject({
      status: "lost",
      lostReason: "Price",
    });
    const fx = await dealByTitle("Brand A EU");
    expect(fx.value).toBe("1100.00");
    expect(fx.legacyCurrencyValue).toMatchObject({ currency: "EUR", fx_source: "ecb" });
    const tbd = await dealByTitle("Brand A tbd");
    expect(tbd.value).toBeNull();
    expect(tbd.labels).toContain("amount-review");
  });

  it("puts vendor deals in a vendor pipeline with the amount kept but no deal value", async () => {
    const vendor = await dealByTitle("Mill B onboarding");
    expect(vendor.value).toBeNull();
    expect(vendor.legacyCurrencyValue).toMatchObject({ amount: "500", currency: "USD" });
    const [pipeline] = await h.db
      .select()
      .from(s.pipelines)
      .where(eq(s.pipelines.id, vendor.pipelineId));
    expect(pipeline).toMatchObject({ name: "Vendor (Bigin import)", recordType: "vendor" });
    const [stage] = await h.db.select().from(s.stages).where(eq(s.stages.id, vendor.stageId));
    expect(stage?.name).toBe("Contacted");
  });

  it("links labels through the label catalog", async () => {
    const rows = await h.db.execute<{ n: string }>(
      sql`select count(*)::text as n from deal_labels dl join labels l on l.id = dl.label_id where l.name = 'USA'`,
    );
    expect(rows.rows[0]?.n).toBe("1");
  });

  it("imports notes on their parent, tasks with types and stage history", async () => {
    const notes = await h.db.select().from(s.notes);
    expect(notes.map((n) => n.entityType).sort()).toEqual(["deal", "person"]);
    const activities = await h.db.select().from(s.activities);
    expect(activities).toHaveLength(3);
    const call = activities.find((a) => a.subject === "Intro call");
    expect(call).toMatchObject({ done: true, ownerId: patId });
    const [type] = await h.db
      .select()
      .from(s.activityTypes)
      .where(eq(s.activityTypes.key, "follow_up_email"));
    expect(type?.name).toBe("Follow-up email");
    expect(activities.find((a) => a.subject === "(no subject)")).toBeDefined();
    const history = await h.db.select().from(s.changeLogs).where(eq(s.changeLogs.field, "stage"));
    expect(history).toHaveLength(1);
  });

  it("adds nothing when run again", async () => {
    const before = await Promise.all(
      ["organizations", "persons", "deals", "notes", "activities", "change_logs"].map(count),
    );
    const again = await run(true);
    if (!again.ok) throw again.error;
    expect(again.value.counts).toMatchObject({
      organizations: 0,
      persons: 0,
      deals: 0,
      notes: 0,
      activities: 0,
    });
    const after = await Promise.all(
      ["organizations", "persons", "deals", "notes", "activities", "change_logs"].map(count),
    );
    expect(after).toEqual(before);
  });
});

describe("refusals", () => {
  it("refuses when a record has no buyer or vendor type", async () => {
    const result = await run(true, {
      recordTypes: recordTypeRows().filter((r) => r.canonical_id !== "p-loose"),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.id).toBe(ERROR_IDS.IMPORT_CANONICAL_PLAN_INVALID);
  });

  it("refuses an owner email that is not a user", async () => {
    const result = await run(false, { owners: { "Pat Owner": "nobody@hula.example.test" } });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.id).toBe(ERROR_IDS.IMPORT_CANONICAL_USER_UNKNOWN);
  });

  it("refuses a vendor deal linked to a buyer company", async () => {
    const deals = DEALS.map((d) =>
      d.canonical_id === "d-vendor" ? { ...d, org_canonical_id: "o-brand" } : d,
    );
    const result = await run(false, { deals });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.id).toBe(ERROR_IDS.IMPORT_CANONICAL_PLAN_INVALID);
  });
});
