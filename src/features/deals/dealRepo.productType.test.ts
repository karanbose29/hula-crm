import { describe, expect, it } from "vitest";
import { PRODUCT_TYPE_FIELD_NAME } from "@/constants/productTypes";
import { customFieldDefs } from "@/db/schema";
import { settings } from "@/db/schema/system";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { createDeal } from "./dealActions";
import { getBoardColumns } from "./dealRepo";

function admin(userId: string) {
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

describe("board card product type", () => {
  it("carries the deal's Product type field to the card", async () => {
    await withTestDb(async (db) => {
      const signal = new AbortController().signal;
      await db.insert(settings).values({
        id: true,
        baseCurrency: "USD",
        defaultVisibilityLevels: { deal: "all", person: "all", organization: "all" },
      });
      await db.insert(customFieldDefs).values({
        targetEntity: "deal",
        type: "multi_option",
        name: PRODUCT_TYPE_FIELD_NAME,
        key: "cf_product_x",
        options: [
          { id: "tshirts", label: "T-shirts" },
          { id: "caps", label: "Caps & Hats" },
        ],
      });
      const u = await seedUser(db);
      const p = await seedPipelineWithStages(db, ["A"]);
      const stageId = p.stages[0]?.id ?? "";
      const base = { pipelineId: p.pipeline.id, stageId };
      await createDeal(
        db,
        admin(u.id),
        { ...base, title: "With", customFields: { cf_product_x: ["caps", "tshirts"] } },
        signal,
      );
      await createDeal(db, admin(u.id), { ...base, title: "Without" }, signal);
      const { cards } = await getBoardColumns(db, admin(u.id), p.pipeline.id, signal);
      const byTitle = Object.fromEntries(cards.map((c) => [c.title, c.productTypes ?? null]));
      expect(byTitle).toEqual({ With: ["caps", "tshirts"], Without: null });
    });
  });

  it("expects a product type on buyer deals outside the Course pipelines only", async () => {
    await withTestDb(async (db) => {
      const signal = new AbortController().signal;
      await db.insert(settings).values({
        id: true,
        baseCurrency: "USD",
        defaultVisibilityLevels: { deal: "all", person: "all", organization: "all" },
      });
      const u = await seedUser(db);
      const expectedOn = async (overrides: { name: string; recordType: "buyer" | "vendor" }) => {
        const p = await seedPipelineWithStages(db, ["A"], overrides);
        const stageId = p.stages[0]?.id ?? "";
        await createDeal(
          db,
          admin(u.id),
          { pipelineId: p.pipeline.id, stageId, title: "D" },
          signal,
        );
        const { cards } = await getBoardColumns(db, admin(u.id), p.pipeline.id, signal);
        return cards[0]?.productTypeExpected;
      };
      expect(await expectedOn({ name: "Sales", recordType: "buyer" })).toBe(true);
      expect(await expectedOn({ name: "Course leads", recordType: "buyer" })).toBe(false);
      expect(await expectedOn({ name: "Factories", recordType: "vendor" })).toBe(false);
    });
  });
});
