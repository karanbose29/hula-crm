import { describe, expect, it } from "vitest";
import { COUNTRY_FIELD_NAME, REGION_FIELD_NAME } from "@/constants/countries";
import { customFieldDefs, persons } from "@/db/schema";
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

describe("board card country", () => {
  it("comes from the contact's Country field, falling back to the deal's Region", async () => {
    await withTestDb(async (db) => {
      const signal = new AbortController().signal;
      await db.insert(settings).values({
        id: true,
        baseCurrency: "USD",
        defaultVisibilityLevels: { deal: "all", person: "all", organization: "all" },
      });
      await db.insert(customFieldDefs).values([
        { targetEntity: "person", type: "text", name: COUNTRY_FIELD_NAME, key: "cf_country_x" },
        { targetEntity: "deal", type: "text", name: REGION_FIELD_NAME, key: "cf_region_x" },
      ]);
      const u = await seedUser(db);
      const p = await seedPipelineWithStages(db, ["A"]);
      const stage = p.stages[0];
      if (!stage) throw new Error("no stage");
      const [withCountry] = await db
        .insert(persons)
        .values({
          name: "Contact One",
          ownerId: u.id,
          visibilityLevel: "all",
          customFields: { cf_country_x: "Germany" },
        })
        .returning();
      if (!withCountry) throw new Error("no person");
      const base = { pipelineId: p.pipeline.id, stageId: stage.id };
      await createDeal(db, admin(u.id), { ...base, title: "A", personId: withCountry.id }, signal);
      await createDeal(
        db,
        admin(u.id),
        { ...base, title: "B", customFields: { cf_region_x: "UK" } },
        signal,
      );
      await createDeal(db, admin(u.id), { ...base, title: "C" }, signal);
      const { cards } = await getBoardColumns(db, admin(u.id), p.pipeline.id, signal);
      const byTitle = Object.fromEntries(cards.map((c) => [c.title, c.country ?? null]));
      expect(byTitle).toEqual({ A: "Germany", B: "UK", C: null });
    });
  });
});
