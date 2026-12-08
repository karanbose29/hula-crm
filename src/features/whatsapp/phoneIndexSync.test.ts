import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { personPhoneIndex, persons } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";

function phones(...values: string[]) {
  return values.map((value) => ({ label: "work", value, primary: false }));
}

describe("person phone index", () => {
  it("indexes a contact's phone numbers when the contact is created", async () => {
    await withTestDb(async (db) => {
      const u = await seedUser(db);
      const [p] = await db
        .insert(persons)
        .values({
          name: "Phone Contact",
          ownerId: u.id,
          visibilityLevel: "all",
          phones: phones("+1 (555) 123-0000", "0044 20 7946 0000", "555 0000"),
        })
        .returning();
      const rows = await db
        .select({ e164: personPhoneIndex.e164 })
        .from(personPhoneIndex)
        .where(eq(personPhoneIndex.personId, p?.id ?? ""));
      expect(rows.map((r) => r.e164).sort()).toEqual(["+15551230000", "+442079460000"]);
    });
  });

  it("follows edits to a contact's phone numbers", async () => {
    await withTestDb(async (db) => {
      const u = await seedUser(db);
      const [p] = await db
        .insert(persons)
        .values({
          name: "Phone Contact",
          ownerId: u.id,
          visibilityLevel: "all",
          phones: phones("+15551230000"),
        })
        .returning();
      const id = p?.id ?? "";
      await db
        .update(persons)
        .set({ phones: phones("+15559998888") })
        .where(eq(persons.id, id));
      const rows = await db
        .select({ e164: personPhoneIndex.e164 })
        .from(personPhoneIndex)
        .where(eq(personPhoneIndex.personId, id));
      expect(rows.map((r) => r.e164)).toEqual(["+15559998888"]);
    });
  });
});
