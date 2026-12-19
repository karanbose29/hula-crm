import { eq } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { calendarAccounts } from "@/db/schema";
import { decryptToken, encryptToken } from "@/features/email/crypto";
import { err, ok, type Result } from "@/types/result";

export type RefreshAccessToken = (
  refreshToken: string,
) => Promise<Result<{ accessToken: string; expiresIn: number; refreshToken?: string }, AppError>>;

export async function calendarAccessToken(
  db: Db,
  accountId: string,
  signal: AbortSignal,
  refresh: RefreshAccessToken,
): Promise<Result<string, AppError>> {
  const [row] = await db
    .select({ enc: calendarAccounts.refreshTokenEnc })
    .from(calendarAccounts)
    .where(eq(calendarAccounts.id, accountId));
  signal.throwIfAborted();
  const plain = row?.enc == null ? null : decryptToken(row.enc);
  if (plain === null || !plain.ok) {
    return err(new AppError(ERROR_IDS.CALENDAR_TOKEN_UNREADABLE, "calendar token unreadable", {}));
  }
  const r = await refresh(plain.value);
  signal.throwIfAborted();
  if (!r.ok) {
    const id =
      r.error.id === ERROR_IDS.GMAIL_GRANT_REVOKED
        ? ERROR_IDS.CALENDAR_GRANT_REVOKED
        : ERROR_IDS.CALENDAR_API_FAILED;
    return err(new AppError(id, "calendar token refresh failed", { cause: r.error.id }));
  }
  if (r.value.refreshToken !== undefined) {
    await db
      .update(calendarAccounts)
      .set({ refreshTokenEnc: encryptToken(r.value.refreshToken), updatedAt: new Date() })
      .where(eq(calendarAccounts.id, accountId));
    signal.throwIfAborted();
  }
  return ok(r.value.accessToken);
}
