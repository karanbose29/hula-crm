import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { AppError } from "@/constants/errorIds";
import { calendarAccounts } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { decryptToken, encryptToken } from "@/features/email/crypto";
import { err, ok } from "@/types/result";
import { calendarAccessToken } from "./calendarToken";

const signal = new AbortController().signal;

async function seedAccount(
  db: Parameters<Parameters<typeof withTestDb>[0]>[0],
  token: Buffer | null,
): Promise<string> {
  const user = await seedUser(db);
  const [a] = await db
    .insert(calendarAccounts)
    .values({ userId: user.id, emailAddress: user.email, refreshTokenEnc: token })
    .returning();
  if (a === undefined) throw new Error("seed failed");
  return a.id;
}

describe("calendar access token", () => {
  it("swaps the stored refresh token for an access token", async () => {
    await withTestDb(async (db) => {
      const id = await seedAccount(db, encryptToken("rt"));
      const seen: string[] = [];
      const r = await calendarAccessToken(db, id, signal, (rt) => {
        seen.push(rt);
        return Promise.resolve(ok({ accessToken: "at", expiresIn: 3600 }));
      });
      expect(r.ok && r.value).toBe("at");
      expect(seen).toEqual(["rt"]);
    });
  });

  it("stores a new refresh token when Google sends one", async () => {
    await withTestDb(async (db) => {
      const id = await seedAccount(db, encryptToken("rt"));
      await calendarAccessToken(db, id, signal, () =>
        Promise.resolve(ok({ accessToken: "at", expiresIn: 3600, refreshToken: "rt2" })),
      );
      const [row] = await db.select().from(calendarAccounts).where(eq(calendarAccounts.id, id));
      const stored = row?.refreshTokenEnc;
      if (stored === null || stored === undefined) throw new Error("token gone");
      const plain = decryptToken(stored);
      expect(plain.ok && plain.value).toBe("rt2");
    });
  });

  it("reports a revoked grant as a calendar that needs reconnecting", async () => {
    await withTestDb(async (db) => {
      const id = await seedAccount(db, encryptToken("rt"));
      const r = await calendarAccessToken(db, id, signal, () =>
        Promise.resolve(err(new AppError("E_GMAIL_002", "invalid_grant"))),
      );
      expect(!r.ok && r.error.id).toBe("E_CAL_005");
    });
  });

  it("reports other token failures as a calendar API failure", async () => {
    await withTestDb(async (db) => {
      const id = await seedAccount(db, encryptToken("rt"));
      const r = await calendarAccessToken(db, id, signal, () =>
        Promise.resolve(err(new AppError("E_GMAIL_001", "500"))),
      );
      expect(!r.ok && r.error.id).toBe("E_CAL_004");
    });
  });

  it("reports a missing or unreadable token without calling Google", async () => {
    await withTestDb(async (db) => {
      const id = await seedAccount(db, null);
      let called = false;
      const r = await calendarAccessToken(db, id, signal, () => {
        called = true;
        return Promise.resolve(ok({ accessToken: "at", expiresIn: 1 }));
      });
      expect(!r.ok && r.error.id).toBe("E_CAL_007");
      expect(called).toBe(false);
    });
  });
});
