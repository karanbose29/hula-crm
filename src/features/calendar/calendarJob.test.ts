import { isNull } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/constants/errorIds";
import { activities, calendarAccounts } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { err } from "@/types/result";
import { fakeClient, meeting, NOW, seedCalendarOwner } from "./calendarImport.test-helpers";
import { runAllCalendarSyncs } from "./calendarJob";
import { type FakeCalendarServer, startFakeCalendarServer } from "./googleCalendarFakeServer";

let fake: FakeCalendarServer;
beforeEach(async () => {
  fake = await startFakeCalendarServer({ pageSize: 50 });
});
afterEach(async () => {
  await fake.close();
});

describe("syncing every connected calendar", () => {
  it("keeps going when one calendar fails, and skips disconnected ones", async () => {
    await withTestDb(async (db) => {
      const good = await seedCalendarOwner(db);
      const broken = await seedUser(db, { email: "broken@example.com" });
      const [brokenAccount] = await db
        .insert(calendarAccounts)
        .values({ userId: broken.id, emailAddress: broken.email })
        .returning();
      const gone = await seedUser(db, { email: "gone@example.com" });
      const [goneAccount] = await db
        .insert(calendarAccounts)
        .values({ userId: gone.id, emailAddress: gone.email, status: "disconnected" })
        .returning();
      fake.seed(meeting());
      const asked: string[] = [];

      const results = await runAllCalendarSyncs(db, {
        now: NOW,
        makeClient: (accountId) => {
          asked.push(accountId);
          return accountId === brokenAccount?.id
            ? { listEvents: () => Promise.resolve(err(new AppError("E_CAL_004", "down"))) }
            : fakeClient(fake);
        },
      });

      expect(asked).not.toContain(goneAccount?.id);
      expect(results.find((r) => r.accountId === brokenAccount?.id)?.ok).toBe(false);
      expect(results.find((r) => r.accountId === good.accountId)?.ok).toBe(true);
      expect(await db.select().from(activities).where(isNull(activities.deletedAt))).toHaveLength(
        1,
      );
    });
  });
});
