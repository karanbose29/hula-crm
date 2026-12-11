import { and, eq, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { deals, organizations, persons } from "@/db/schema";
import { settings } from "@/db/schema/system";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { adminActor } from "@/features/contacts/mergeTestActors";
import { createDeal } from "@/features/deals/dealActions";
import { runCleanup } from "./runCleanup";

const signal = new AbortController().signal;

function session(userId: string) {
  return {
    userId,
    isAdmin: true,
    isActive: true,
    sessionLive: true,
    visibilityGroupIds: [] as string[],
    managedUserIds: [] as string[],
    primaryVisibilityGroupId: null as string | null,
    flags: {} as Record<string, boolean>,
  };
}

async function seed(db: Parameters<Parameters<typeof withTestDb>[0]>[0]) {
  await db.insert(settings).values({
    id: true,
    baseCurrency: "USD",
    defaultVisibilityLevels: { deal: "all", person: "all", organization: "all" },
  });
  const u = await seedUser(db);
  const [org] = await db
    .insert(organizations)
    .values({
      name: "ACME-TEX INTERNATIONAL ACME-TEX INTERNATIONAL",
      ownerId: u.id,
      visibilityLevel: "all" as const,
    })
    .returning();
  const email = (value: string) => [{ label: "work", value, primary: true }];
  const [jane] = await db
    .insert(persons)
    .values({
      name: "Jane Roe",
      emails: email("jane@acme.example"),
      orgId: org?.id ?? null,
      ownerId: u.id,
      visibilityLevel: "all" as const,
    })
    .returning();
  const [janeDup] = await db
    .insert(persons)
    .values({ name: "jane roe jane roe", ownerId: u.id, visibilityLevel: "all" as const })
    .returning();
  await db.insert(persons).values([
    {
      name: "Sam Twin",
      emails: email("sam@one.example"),
      ownerId: u.id,
      visibilityLevel: "all" as const,
    },
    {
      name: "Sam Twin",
      emails: email("sam@two.example"),
      ownerId: u.id,
      visibilityLevel: "all" as const,
    },
    { name: "Lee Solo Lee Solo", ownerId: u.id, visibilityLevel: "all" as const },
  ]);
  const p = await seedPipelineWithStages(db, ["A"]);
  const base = { pipelineId: p.pipeline.id, stageId: p.stages[0]?.id ?? "" };
  const d1 = await createDeal(
    db,
    session(u.id),
    { ...base, title: "Jane Roe - Acme Knits (UK) deal", personId: janeDup?.id ?? null },
    signal,
  );
  const d2 = await createDeal(
    db,
    session(u.id),
    { ...base, title: "Jane Roe deal", personId: jane?.id ?? null, orgId: org?.id ?? null },
    signal,
  );
  if (!d1.ok || !d2.ok || jane === undefined || janeDup === undefined) throw new Error("seed");
  return { actor: adminActor(u.id), jane, janeDup, d1: d1.value, d2: d2.value };
}

describe("runCleanup", () => {
  it("counts the changes without writing on a dry run", async () => {
    await withTestDb(async (db) => {
      const s = await seed(db);
      const r = await runCleanup(db, s.actor, { apply: false }, signal);
      expect(r.summary).toMatchObject({
        mergeGroups: 1,
        recordsMerged: 1,
        reviewGroups: 1,
        personNames: 1,
        companyNames: 1,
        dealTitles: 2,
      });
      const [d] = await db.select().from(deals).where(eq(deals.id, s.d1.id));
      expect(d?.title).toBe("Jane Roe - Acme Knits (UK) deal");
      const live = await db.select().from(persons).where(isNull(persons.deletedAt));
      expect(live).toHaveLength(5);
    });
  });

  it("merges duplicates, fixes doubled names and cleans deal titles", async () => {
    await withTestDb(async (db) => {
      const s = await seed(db);
      const r = await runCleanup(db, s.actor, { apply: true }, signal);
      expect(r.summary.failed).toBe(0);
      const live = await db.select().from(persons).where(isNull(persons.deletedAt));
      expect(live.map((p) => p.name).sort()).toEqual([
        "Jane Roe",
        "Lee Solo",
        "Sam Twin",
        "Sam Twin",
      ]);
      const [d1] = await db.select().from(deals).where(eq(deals.id, s.d1.id));
      expect(d1?.title).toBe("Acme Knits");
      expect(d1?.personId).toBe(s.jane.id);
      const [d2] = await db.select().from(deals).where(eq(deals.id, s.d2.id));
      expect(d2?.title).toBe("ACME-TEX INTERNATIONAL");
      const [org] = await db.select().from(organizations);
      expect(org?.name).toBe("ACME-TEX INTERNATIONAL");
      const again = await runCleanup(db, s.actor, { apply: false }, signal);
      expect(again.summary).toMatchObject({ mergeGroups: 0, personNames: 0, dealTitles: 0 });
    });
  });

  it("lists every change for the review file", async () => {
    await withTestDb(async (db) => {
      const s = await seed(db);
      const r = await runCleanup(db, s.actor, { apply: false }, signal);
      expect(r.changes.map((c) => c.kind).sort()).toEqual([
        "company name",
        "deal title",
        "deal title",
        "merge",
        "person name",
        "same name, needs review",
      ]);
    });
  });

  it("merges review groups too, keeping every email from each record", async () => {
    await withTestDb(async (db) => {
      const s = await seed(db);
      const r = await runCleanup(db, s.actor, { apply: true, mergeReview: true }, signal);
      expect(r.summary).toMatchObject({ mergeGroups: 2, reviewGroups: 0, failed: 0 });
      const twins = await db
        .select()
        .from(persons)
        .where(and(eq(persons.name, "Sam Twin"), isNull(persons.deletedAt)));
      expect(twins).toHaveLength(1);
      expect(twins[0]?.emails.map((e) => e.value).sort()).toEqual([
        "sam@one.example",
        "sam@two.example",
      ]);
    });
  });

  it("removes an email or phone listed twice on one person", async () => {
    await withTestDb(async (db) => {
      const s = await seed(db);
      const point = (value: string) => ({ label: "work", value, primary: true });
      const [rep] = await db
        .insert(persons)
        .values({
          name: "Ria Repeat",
          emails: [point("ria@x.example"), point("RIA@x.example")],
          phones: [point("+44 20 7946 0000"), point("020 7946 0000")],
          ownerId: s.jane.ownerId,
          visibilityLevel: "all" as const,
        })
        .returning();
      const dry = await runCleanup(db, s.actor, { apply: false }, signal);
      expect(dry.summary.repeatedContactPoints).toBe(1);
      await runCleanup(db, s.actor, { apply: true }, signal);
      const [after] = await db
        .select()
        .from(persons)
        .where(eq(persons.id, rep?.id ?? ""));
      expect(after?.emails).toHaveLength(1);
      expect(after?.phones).toHaveLength(1);
    });
  });
});
