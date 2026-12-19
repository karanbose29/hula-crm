import { ne } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import {
  CALENDAR_ACCOUNT_SYNC_TIMEOUT_MS,
  CALENDAR_SYNC_CRON,
  GOOGLE_CALENDAR_API_BASE,
} from "@/constants/calendar";
import { PGBOSS_QUEUE_CALENDAR_SYNC } from "@/constants/jobNames";
import { type Db, db as defaultDb } from "@/db/client";
import { calendarAccounts } from "@/db/schema";
import { makeRefresh } from "@/features/email/gmailRefresh";
import { syncCalendarAccount } from "./calendarImport";
import { calendarAccessToken } from "./calendarToken";
import { type CalendarClient, makeCalendarClient } from "./googleCalendarClient";

export interface AccountSyncResult {
  accountId: string;
  ok: boolean;
}

export async function runAllCalendarSyncs(
  db: Db,
  args: { now: Date; makeClient: (accountId: string, signal: AbortSignal) => CalendarClient },
): Promise<AccountSyncResult[]> {
  const rows = await db
    .select({ id: calendarAccounts.id })
    .from(calendarAccounts)
    .where(ne(calendarAccounts.status, "disconnected"));
  const results: AccountSyncResult[] = [];
  for (const row of rows) {
    const signal = AbortSignal.timeout(CALENDAR_ACCOUNT_SYNC_TIMEOUT_MS);
    const client = args.makeClient(row.id, signal);
    const r = await syncCalendarAccount(db, { accountId: row.id, client, now: args.now, signal });
    if (!r.ok) console.error("[calendar.sync] failed", { accountId: row.id, errorId: r.error.id });
    results.push({ accountId: row.id, ok: r.ok });
  }
  return results;
}

export function googleCalendarClient(
  db: Db,
  accountId: string,
  signal: AbortSignal,
): CalendarClient {
  return makeCalendarClient({
    baseUrl: GOOGLE_CALENDAR_API_BASE,
    accessToken: (s) => calendarAccessToken(db, accountId, s, makeRefresh(signal)),
  });
}

export async function registerCalendarSyncJob(boss: PgBoss): Promise<void> {
  await boss.createQueue(PGBOSS_QUEUE_CALENDAR_SYNC, { policy: "exclusive" });
  await boss.work(PGBOSS_QUEUE_CALENDAR_SYNC, async () => {
    await runAllCalendarSyncs(defaultDb, {
      now: new Date(),
      makeClient: (accountId, signal) => googleCalendarClient(defaultDb, accountId, signal),
    });
  });
  await boss.schedule(PGBOSS_QUEUE_CALENDAR_SYNC, CALENDAR_SYNC_CRON);
}
