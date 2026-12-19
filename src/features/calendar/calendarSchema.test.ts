import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { activities, activityTypes, calendarAccounts, calendarEventLinks } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];

async function seedMeeting(db: Db, ownerId: string): Promise<string> {
  const [type] = await db.select().from(activityTypes).where(eq(activityTypes.key, "meeting"));
  if (type === undefined) throw new Error("meeting type missing");
  const [a] = await db
    .insert(activities)
    .values({ typeId: type.id, subject: "Sync", ownerId, assigneeId: ownerId })
    .returning({ id: activities.id });
  if (a === undefined) throw new Error("activity seed failed");
  return a.id;
}

describe("calendar connection tables", () => {
  it("keeps one calendar per person", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      await db.insert(calendarAccounts).values({ userId: user.id, emailAddress: user.email });
      await expect(
        db.insert(calendarAccounts).values({ userId: user.id, emailAddress: user.email }),
      ).rejects.toThrow();
    });
  });

  it("starts a new connection as connected with no sync yet", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const [row] = await db
        .insert(calendarAccounts)
        .values({ userId: user.id, emailAddress: user.email })
        .returning();
      expect(row?.status).toBe("connected");
      expect(row?.lastSyncAt).toBeNull();
    });
  });

  it("links a Google event to one activity, once per calendar", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const [account] = await db
        .insert(calendarAccounts)
        .values({ userId: user.id, emailAddress: user.email })
        .returning();
      if (account === undefined) throw new Error("account seed failed");
      const first = await seedMeeting(db, user.id);
      const second = await seedMeeting(db, user.id);
      const updated = new Date("2026-12-01T10:00:00Z");
      await db.insert(calendarEventLinks).values({
        activityId: first,
        accountId: account.id,
        googleEventId: "evt1",
        googleUpdatedAt: updated,
      });
      await expect(
        db.insert(calendarEventLinks).values({
          activityId: second,
          accountId: account.id,
          googleEventId: "evt1",
          googleUpdatedAt: updated,
        }),
      ).rejects.toThrow();
    });
  });

  it("drops the event links when a calendar connection is removed", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const [account] = await db
        .insert(calendarAccounts)
        .values({ userId: user.id, emailAddress: user.email })
        .returning();
      if (account === undefined) throw new Error("account seed failed");
      const activityId = await seedMeeting(db, user.id);
      await db.insert(calendarEventLinks).values({
        activityId,
        accountId: account.id,
        googleEventId: "evt1",
        googleUpdatedAt: new Date(),
      });
      await db.delete(calendarAccounts).where(eq(calendarAccounts.id, account.id));
      expect(await db.select().from(calendarEventLinks)).toHaveLength(0);
      expect(await db.select().from(activities).where(eq(activities.id, activityId))).toHaveLength(
        1,
      );
    });
  });
});
