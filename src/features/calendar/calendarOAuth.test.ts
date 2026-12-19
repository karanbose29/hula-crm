import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { CALENDAR_EVENTS_SCOPE } from "@/constants/calendar";
import { calendarAccounts } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { decryptToken } from "@/features/email/crypto";
import { ok } from "@/types/result";
import { bindCalendarAccount, buildCalendarAuthUrl } from "./calendarOAuth";

const signal = new AbortController().signal;

function deps(over: { email?: string; hd?: string | null; scopes?: string[]; refresh?: string }) {
  return {
    exchangeCode: () =>
      Promise.resolve(
        ok({
          accessToken: "at",
          refreshToken: over.refresh ?? "rt",
          scopes: over.scopes ?? ["openid", "email", CALENDAR_EVENTS_SCOPE],
        }),
      ),
    fetchIdentity: () =>
      Promise.resolve(
        ok({
          email: over.email ?? "me@example.com",
          emailVerified: true,
          hd: over.hd === undefined ? "example.com" : over.hd,
        }),
      ),
  };
}

describe("calendar consent link", () => {
  const params = new URLSearchParams(buildCalendarAuthUrl("s1").split("?")[1]);

  it("asks only to see and edit calendar events, plus who you are", () => {
    expect(params.get("scope")?.split(" ").sort()).toEqual(
      ["email", "openid", CALENDAR_EVENTS_SCOPE].sort(),
    );
  });

  it("returns to the calendar callback, offline, inside the Workspace domain", () => {
    expect(params.get("redirect_uri")).toMatch(/\/api\/calendar\/oauth\/callback$/);
    expect(params.get("access_type")).toBe("offline");
    expect(params.get("prompt")).toBe("consent");
    expect(params.get("hd")).toBe("example.com");
    expect(params.get("state")).toBe("s1");
  });
});

describe("binding a calendar", () => {
  it("connects the signed-in person's own calendar and keeps the token encrypted", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db, { email: "me@example.com" });
      const r = await bindCalendarAccount({
        db,
        signal,
        code: "c",
        userId: user.id,
        userEmail: "me@example.com",
        deps: deps({}),
      });
      expect(r.ok).toBe(true);
      const [row] = await db
        .select()
        .from(calendarAccounts)
        .where(eq(calendarAccounts.userId, user.id));
      expect(row?.status).toBe("connected");
      expect(row?.emailAddress).toBe("me@example.com");
      const token = row?.refreshTokenEnc;
      if (token === null || token === undefined) throw new Error("no token stored");
      const plain = decryptToken(token);
      expect(plain.ok && plain.value).toBe("rt");
    });
  });

  it("refuses a different Google account than the one signed in", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db, { email: "me@example.com" });
      const r = await bindCalendarAccount({
        db,
        signal,
        code: "c",
        userId: user.id,
        userEmail: "me@example.com",
        deps: deps({ email: "someone@example.com" }),
      });
      expect(!r.ok && r.error.id).toBe("E_CAL_002");
      expect(await db.select().from(calendarAccounts)).toHaveLength(0);
    });
  });

  it("refuses an account outside the Workspace domain", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db, { email: "me@example.com" });
      const r = await bindCalendarAccount({
        db,
        signal,
        code: "c",
        userId: user.id,
        userEmail: "me@example.com",
        deps: deps({ hd: null }),
      });
      expect(!r.ok && r.error.id).toBe("E_CAL_002");
    });
  });

  it("refuses when the calendar permission was unticked on Google's screen", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db, { email: "me@example.com" });
      const r = await bindCalendarAccount({
        db,
        signal,
        code: "c",
        userId: user.id,
        userEmail: "me@example.com",
        deps: deps({ scopes: ["openid", "email"] }),
      });
      expect(!r.ok && r.error.id).toBe("E_CAL_003");
      expect(await db.select().from(calendarAccounts)).toHaveLength(0);
    });
  });

  it("reconnecting replaces the token and clears an old error", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db, { email: "me@example.com" });
      await db.insert(calendarAccounts).values({
        userId: user.id,
        emailAddress: "me@example.com",
        status: "error",
        lastErrorId: "E_CAL_005",
      });
      const r = await bindCalendarAccount({
        db,
        signal,
        code: "c",
        userId: user.id,
        userEmail: "me@example.com",
        deps: deps({ refresh: "rt2" }),
      });
      expect(r.ok).toBe(true);
      const rows = await db.select().from(calendarAccounts);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.status).toBe("connected");
      expect(rows[0]?.lastErrorId).toBeNull();
    });
  });
});
