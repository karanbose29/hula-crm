import { describe, expect, it } from "vitest";
import { CALENDAR_EVENTS_SCOPE } from "@/constants/calendar";
import { calendarAccounts } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { ok } from "@/types/result";
import { completeCalendarConnect } from "./completeCalendarConnect";

const signal = new AbortController().signal;
const deps = {
  exchangeCode: () =>
    Promise.resolve(ok({ accessToken: "at", refreshToken: "rt", scopes: [CALENDAR_EVENTS_SCOPE] })),
  fetchIdentity: () =>
    Promise.resolve(ok({ email: "me@example.com", emailVerified: true, hd: "example.com" })),
};

describe("finishing a calendar connection", () => {
  it("connects and asks for a first sync straight away", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db, { email: "me@example.com" });
      const queued: number[] = [];
      const r = await completeCalendarConnect({
        db,
        signal,
        userId: user.id,
        query: { code: "c", state: "s1" },
        stateCookie: "s1",
        deps,
        enqueueSync: () => {
          queued.push(1);
          return Promise.resolve();
        },
      });
      expect(r).toBe("ok");
      expect(queued).toHaveLength(1);
      expect(await db.select().from(calendarAccounts)).toHaveLength(1);
    });
  });

  it("refuses when the state does not match the cookie", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db, { email: "me@example.com" });
      const r = await completeCalendarConnect({
        db,
        signal,
        userId: user.id,
        query: { code: "c", state: "s1" },
        stateCookie: "other",
        deps,
        enqueueSync: () => Promise.resolve(),
      });
      expect(r).toBe("error");
      expect(await db.select().from(calendarAccounts)).toHaveLength(0);
    });
  });

  it("refuses a reply from Google without a code", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db, { email: "me@example.com" });
      const r = await completeCalendarConnect({
        db,
        signal,
        userId: user.id,
        query: { error: "access_denied", state: "s1" },
        stateCookie: "s1",
        deps,
        enqueueSync: () => Promise.resolve(),
      });
      expect(r).toBe("error");
    });
  });

  it("still connects if the first sync cannot be queued", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db, { email: "me@example.com" });
      const r = await completeCalendarConnect({
        db,
        signal,
        userId: user.id,
        query: { code: "c", state: "s1" },
        stateCookie: "s1",
        deps,
        enqueueSync: () => Promise.reject(new Error("queue down")),
      });
      expect(r).toBe("ok");
    });
  });
});
