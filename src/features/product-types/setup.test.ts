import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { PRODUCT_TYPE_FIELD_NAME, PRODUCT_TYPES } from "@/constants/productTypes";
import { customFieldDefs, deals } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { ensureProductTypeField, guessDealProductTypes } from "./setup";

const signal = new AbortController().signal;

function fieldOf(cf: unknown, key: string): unknown {
  return (cf as Record<string, unknown>)[key] ?? null;
}

async function seedDeals(
  db: Parameters<Parameters<typeof withTestDb>[0]>[0],
  pipelineName: string,
) {
  const u = await seedUser(db);
  const p = await seedPipelineWithStages(db, ["A"], { name: pipelineName });
  const base = {
    pipelineId: p.pipeline.id,
    stageId: p.stages[0]?.id ?? "",
    ownerId: u.id,
    visibilityLevel: "all" as const,
  };
  return { base };
}

describe("ensureProductTypeField", () => {
  it("creates a multi-choice Product type field shown on every deal form", async () => {
    await withTestDb(async (db) => {
      const r = await ensureProductTypeField(db, signal);
      const [def] = await db
        .select()
        .from(customFieldDefs)
        .where(eq(customFieldDefs.name, PRODUCT_TYPE_FIELD_NAME));
      expect(def).toMatchObject({
        targetEntity: "deal",
        type: "multi_option",
        showInAddForm: true,
        isImportant: true,
        key: r.key,
      });
      expect(def?.options.map((o) => o.id)).toEqual(PRODUCT_TYPES.map((p) => p.id));
    });
  });

  it("turns an existing text field into the pick-list and converts its values", async () => {
    await withTestDb(async (db) => {
      await db.insert(customFieldDefs).values({
        targetEntity: "deal",
        type: "text",
        name: PRODUCT_TYPE_FIELD_NAME,
        key: "product_type",
      });
      const { base } = await seedDeals(db, "Sales");
      await db.insert(deals).values([
        { ...base, title: "One", customFields: { product_type: "Hoodies, caps" } },
        { ...base, title: "Two", customFields: { product_type: "something odd" } },
      ]);
      const r = await ensureProductTypeField(db, signal);
      expect(r).toEqual({ key: "product_type", converted: 2 });
      const rows = await db.select({ t: deals.title, cf: deals.customFields }).from(deals);
      const byTitle = Object.fromEntries(rows.map((x) => [x.t, fieldOf(x.cf, "product_type")]));
      expect(byTitle).toEqual({ One: ["hoodies", "caps"], Two: ["other"] });
      const again = await ensureProductTypeField(db, signal);
      expect(again.converted).toBe(0);
    });
  });
});

describe("guessDealProductTypes", () => {
  it("counts guesses from titles and labels, and writes them only when asked", async () => {
    await withTestDb(async (db) => {
      const { key } = await ensureProductTypeField(db, signal);
      const { base } = await seedDeals(db, "Sales");
      const course = await seedDeals(db, "Course");
      await db.insert(deals).values([
        { ...base, title: "Brand A t-shirts" },
        { ...base, title: "Brand B", labels: ["uniforms"] },
        { ...base, title: "Brand C intro" },
        { ...base, title: "Brand D dresses", customFields: { [key]: ["caps"] } },
        { ...course.base, title: "Course caps workshop" },
      ]);
      const dry = await guessDealProductTypes(db, { apply: false }, signal);
      expect(dry).toEqual({ empty: 3, guessed: 2, byType: { tshirts: 1, uniforms: 1 } });
      const untouched = await db.select({ cf: deals.customFields }).from(deals);
      expect(untouched.filter((r) => fieldOf(r.cf, key) !== null)).toHaveLength(1);
      await guessDealProductTypes(db, { apply: true }, signal);
      const rows = await db.select({ t: deals.title, cf: deals.customFields }).from(deals);
      const byTitle = Object.fromEntries(rows.map((x) => [x.t, fieldOf(x.cf, key)]));
      expect(byTitle).toEqual({
        "Brand A t-shirts": ["tshirts"],
        "Brand B": ["uniforms"],
        "Brand C intro": null,
        "Brand D dresses": ["caps"],
        "Course caps workshop": null,
      });
    });
  });
});
