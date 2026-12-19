import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { calendarAccounts } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { encryptToken } from "@/features/email/crypto";
import { disconnectCalendar, getCalendarStatus } from "./calendarConnection";

const signal = new AbortController().signal;

describe("calendar connection status", () => {
  it("is empty before connecting", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      expect(await getCalendarStatus(db, user.id, signal)).toBeNull();
    });
  });

  it("shows the address, state, last sync and last error", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const synced = new Date("2026-12-19T12:00:00Z");
      await db.insert(calendarAccounts).values({
        userId: user.id,
        emailAddress: user.email,
        lastSyncAt: synced,
        lastErrorId: "E_CAL_004",
      });
      expect(await getCalendarStatus(db, user.id, signal)).toEqual({
        emailAddress: user.email,
        status: "connected",
        lastSyncAt: synced,
        lastErrorId: "E_CAL_004",
      });
    });
  });
});

describe("disconnecting a calendar", () => {
  it("forgets the token and stops syncing, for your own calendar only", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db);
      const other = await seedUser(db);
      for (const u of [me, other]) {
        await db.insert(calendarAccounts).values({
          userId: u.id,
          emailAddress: u.email,
          refreshTokenEnc: encryptToken("rt"),
        });
      }
      await disconnectCalendar(db, me.id, signal);
      const [mine] = await db
        .select()
        .from(calendarAccounts)
        .where(eq(calendarAccounts.userId, me.id));
      const [theirs] = await db
        .select()
        .from(calendarAccounts)
        .where(eq(calendarAccounts.userId, other.id));
      expect(mine?.status).toBe("disconnected");
      expect(mine?.refreshTokenEnc).toBeNull();
      expect(theirs?.status).toBe("connected");
      expect(theirs?.refreshTokenEnc).not.toBeNull();
    });
  });
});
