import { eq } from "drizzle-orm";
import type { CalendarAccountStatus } from "@/constants/calendar";
import type { Db } from "@/db/client";
import { calendarAccounts } from "@/db/schema";

export interface CalendarStatus {
  emailAddress: string;
  status: CalendarAccountStatus;
  lastSyncAt: Date | null;
  lastErrorId: string | null;
}

export async function getCalendarStatus(
  db: Db,
  userId: string,
  signal: AbortSignal,
): Promise<CalendarStatus | null> {
  const [row] = await db
    .select({
      emailAddress: calendarAccounts.emailAddress,
      status: calendarAccounts.status,
      lastSyncAt: calendarAccounts.lastSyncAt,
      lastErrorId: calendarAccounts.lastErrorId,
    })
    .from(calendarAccounts)
    .where(eq(calendarAccounts.userId, userId));
  signal.throwIfAborted();
  return row ?? null;
}

export async function disconnectCalendar(
  db: Db,
  userId: string,
  signal: AbortSignal,
): Promise<void> {
  await db
    .update(calendarAccounts)
    .set({
      status: "disconnected",
      refreshTokenEnc: null,
      lastErrorId: null,
      updatedAt: new Date(),
    })
    .where(eq(calendarAccounts.userId, userId));
  signal.throwIfAborted();
}
