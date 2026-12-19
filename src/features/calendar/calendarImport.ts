import { eq } from "drizzle-orm";
import {
  CALENDAR_CURSOR_OVERLAP_MINUTES,
  CALENDAR_FULL_RESCAN_HOURS,
  CALENDAR_WINDOW_DAYS,
  MEETING_ACTIVITY_TYPE_KEY,
} from "@/constants/calendar";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { activityTypes, calendarAccounts } from "@/db/schema";
import { hydrateActor } from "@/server/hydrateActor";
import { err, ok, type Result } from "@/types/result";
import { applyEvent, type EventOutcome } from "./applyEvent";
import type { CalendarClient } from "./googleCalendarClient";

export type SyncCounts = Record<EventOutcome, number>;

export interface SyncArgs {
  accountId: string;
  client: CalendarClient;
  now: Date;
  signal: AbortSignal;
}

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

type Account = typeof calendarAccounts.$inferSelect;

function needsFullScan(a: Account, now: Date): boolean {
  if (a.lastFullSyncAt === null) return true;
  return now.getTime() - a.lastFullSyncAt.getTime() >= CALENDAR_FULL_RESCAN_HOURS * HOUR_MS;
}

function changedSince(a: Account): Date | undefined {
  const base = a.updatedCursor ?? a.lastSyncAt;
  return base === null
    ? undefined
    : new Date(base.getTime() - CALENDAR_CURSOR_OVERLAP_MINUTES * MINUTE_MS);
}

function latestUpdate(updates: string[], current: Date | null): Date | null {
  return updates.reduce<Date | null>((max, u) => {
    const d = new Date(u);
    return max === null || d.getTime() > max.getTime() ? d : max;
  }, current);
}

async function meetingTypeId(db: Db, signal: AbortSignal): Promise<Result<string, AppError>> {
  const [type] = await db
    .select({ id: activityTypes.id })
    .from(activityTypes)
    .where(eq(activityTypes.key, MEETING_ACTIVITY_TYPE_KEY));
  signal.throwIfAborted();
  if (type === undefined) {
    return err(
      new AppError(ERROR_IDS.CALENDAR_RESPONSE_INVALID, "meeting activity type missing", {}),
    );
  }
  return ok(type.id);
}

async function recordFailure(
  db: Db,
  accountId: string,
  e: AppError,
  signal: AbortSignal,
): Promise<void> {
  const revoked = e.id === ERROR_IDS.CALENDAR_GRANT_REVOKED;
  await db
    .update(calendarAccounts)
    .set({
      lastErrorId: e.id,
      updatedAt: new Date(),
      ...(revoked ? { status: "error" as const } : {}),
    })
    .where(eq(calendarAccounts.id, accountId));
  signal.throwIfAborted();
}

export async function syncCalendarAccount(
  db: Db,
  args: SyncArgs,
): Promise<Result<SyncCounts, AppError>> {
  const counts: SyncCounts = { imported: 0, updated: 0, removed: 0, skipped: 0 };
  const [account] = await db
    .select()
    .from(calendarAccounts)
    .where(eq(calendarAccounts.id, args.accountId));
  args.signal.throwIfAborted();
  if (account === undefined || account.status === "disconnected") return ok(counts);
  const actor = await hydrateActor(db, account.userId, args.signal);
  if (actor === null) return ok(counts);
  const typeId = await meetingTypeId(db, args.signal);
  if (!typeId.ok) return typeId;

  const full = needsFullScan(account, args.now);
  const events = await args.client.listEvents({
    timeMin: new Date(args.now.getTime() - CALENDAR_WINDOW_DAYS * DAY_MS),
    timeMax: new Date(args.now.getTime() + CALENDAR_WINDOW_DAYS * DAY_MS),
    updatedMin: full ? undefined : changedSince(account),
    signal: args.signal,
  });
  if (!events.ok) {
    await recordFailure(db, account.id, events.error, args.signal);
    return events;
  }

  const ctx = {
    accountId: account.id,
    actor,
    meetingTypeId: typeId.value,
    now: args.now,
    signal: args.signal,
  };
  for (const e of events.value) {
    const r = await applyEvent(db, ctx, e);
    if (!r.ok) {
      await recordFailure(db, account.id, r.error, args.signal);
      return r;
    }
    counts[r.value] += 1;
  }

  await db
    .update(calendarAccounts)
    .set({
      lastSyncAt: args.now,
      lastFullSyncAt: full ? args.now : account.lastFullSyncAt,
      updatedCursor: latestUpdate(
        events.value.map((e) => e.updated),
        account.updatedCursor,
      ),
      lastErrorId: null,
      status: "connected",
      updatedAt: new Date(),
    })
    .where(eq(calendarAccounts.id, account.id));
  args.signal.throwIfAborted();
  return ok(counts);
}
