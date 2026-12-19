import { and, eq } from "drizzle-orm";
import { type AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { calendarEventLinks } from "@/db/schema";
import { updateActivity } from "@/features/activities/activityUpdate";
import { createActivity } from "@/features/activities/repo";
import { resolveLink } from "@/features/email/linking";
import type { PermSetUser } from "@/features/permissions/effective";
import { ok, type Result } from "@/types/result";
import { visibleGuestIds } from "./calendarGuests";
import {
  type EventActivityFields,
  eventGuestEmails,
  eventToActivityFields,
  isSyncableEvent,
} from "./eventMapping";
import type { GoogleCalendarEvent } from "./googleCalendarSchemas";
import { removeSyncedActivity } from "./removeSyncedActivity";

export type EventOutcome = "imported" | "updated" | "removed" | "skipped";

export interface ApplyContext {
  accountId: string;
  actor: PermSetUser;
  meetingTypeId: string;
  now: Date;
  signal: AbortSignal;
}

type Link = typeof calendarEventLinks.$inferSelect;

async function findLink(db: Db, ctx: ApplyContext, eventId: string): Promise<Link | undefined> {
  const [link] = await db
    .select()
    .from(calendarEventLinks)
    .where(
      and(
        eq(calendarEventLinks.accountId, ctx.accountId),
        eq(calendarEventLinks.googleEventId, eventId),
      ),
    );
  ctx.signal.throwIfAborted();
  return link;
}

const NOT_OURS_TO_UPDATE: readonly string[] = [
  ERROR_IDS.ACTIVITY_NOT_FOUND,
  ERROR_IDS.ACTIVITY_FORBIDDEN,
];

function isGone(r: Result<unknown, AppError>): boolean {
  return !r.ok && NOT_OURS_TO_UPDATE.includes(r.error.id);
}

async function removeLinked(
  db: Db,
  ctx: ApplyContext,
  link: Link,
): Promise<Result<EventOutcome, AppError>> {
  const removed = await removeSyncedActivity(db, link.activityId, ctx.actor.id, ctx.signal);
  await db.delete(calendarEventLinks).where(eq(calendarEventLinks.activityId, link.activityId));
  ctx.signal.throwIfAborted();
  return ok(removed ? "removed" : "skipped");
}

async function updateLinked(
  db: Db,
  ctx: ApplyContext,
  link: Link,
  fields: EventActivityFields,
  updated: Date,
): Promise<Result<EventOutcome, AppError>> {
  const r = await updateActivity(db, ctx.actor, { id: link.activityId, ...fields }, ctx.signal);
  if (!r.ok && !isGone(r)) return r;
  await db
    .update(calendarEventLinks)
    .set({ googleUpdatedAt: updated })
    .where(eq(calendarEventLinks.activityId, link.activityId));
  ctx.signal.throwIfAborted();
  return ok(isGone(r) ? "skipped" : "updated");
}

function endedBy(fields: EventActivityFields, now: Date): Date | null {
  const last = fields.endAt ?? fields.dueAt;
  if (last === null) return null;
  const end = new Date(last);
  return end.getTime() < now.getTime() ? end : null;
}

async function importNew(
  db: Db,
  ctx: ApplyContext,
  e: GoogleCalendarEvent,
  fields: EventActivityFields,
): Promise<Result<EventOutcome, AppError>> {
  const guests = eventGuestEmails(e);
  const link = await resolveLink(
    db,
    { owner: ctx.actor, participants: guests, fromEmail: e.organizer?.email ?? "" },
    ctx.signal,
  );
  if (link.kind !== "linked") return ok("skipped");
  const guestIds = await visibleGuestIds(db, ctx.actor, guests, ctx.signal);
  const ended = endedBy(fields, ctx.now);
  const created = await createActivity(
    db,
    ctx.actor,
    {
      typeId: ctx.meetingTypeId,
      ...fields,
      personId: link.personId,
      dealId: link.dealId,
      assigneeId: ctx.actor.id,
      guestPersonIds: guestIds,
      done: ended !== null,
    },
    ctx.signal,
    { doneAtOverride: ended ?? undefined, scheduleReminder: ended === null },
  );
  if (!created.ok) return created;
  await db.insert(calendarEventLinks).values({
    activityId: created.value.id,
    accountId: ctx.accountId,
    googleEventId: e.id,
    googleUpdatedAt: new Date(e.updated),
  });
  ctx.signal.throwIfAborted();
  return ok("imported");
}

export async function applyEvent(
  db: Db,
  ctx: ApplyContext,
  e: GoogleCalendarEvent,
): Promise<Result<EventOutcome, AppError>> {
  const link = await findLink(db, ctx, e.id);
  if (e.status === "cancelled")
    return link === undefined ? ok("skipped") : removeLinked(db, ctx, link);
  if (!isSyncableEvent(e)) return ok("skipped");
  const updated = new Date(e.updated);
  if (link !== undefined && link.googleUpdatedAt.getTime() >= updated.getTime())
    return ok("skipped");
  const fields = eventToActivityFields(e);
  if (link !== undefined) return updateLinked(db, ctx, link, fields, updated);
  return importNew(db, ctx, e, fields);
}
