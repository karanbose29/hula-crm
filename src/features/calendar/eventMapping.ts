import { SKIPPED_EVENT_TYPES, UNTITLED_MEETING } from "@/constants/calendar";
import { composeDueAtIso } from "@/features/activities/activityTime";
import type { GoogleCalendarEvent } from "./googleCalendarSchemas";

export interface EventActivityFields {
  subject: string;
  dueAt: string | null;
  endAt: string | null;
  allDay: boolean;
  durationMinutes: number | null;
  location: string | null;
  videoCallUrl: string | null;
}

const MS_PER_MINUTE = 60_000;
const TEXT_LIMIT = 255;

function clip(v: string): string {
  return v.slice(0, TEXT_LIMIT);
}

function lengthMinutes(s: Date, e: Date | null): number | null {
  if (e === null) return null;
  const minutes = Math.round((e.getTime() - s.getTime()) / MS_PER_MINUTE);
  return minutes > 0 ? minutes : null;
}

function httpsOnly(uri: string | undefined): string | null {
  if (uri === undefined || !URL.canParse(uri)) return null;
  return new URL(uri).protocol === "https:" ? uri : null;
}

export function meetLinkOf(e: GoogleCalendarEvent): string | null {
  const direct = httpsOnly(e.hangoutLink);
  if (direct !== null) return direct;
  const video = e.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video");
  return httpsOnly(video?.uri);
}

export function isSyncableEvent(e: GoogleCalendarEvent): boolean {
  if (e.eventType !== undefined && SKIPPED_EVENT_TYPES.includes(e.eventType)) return false;
  return e.start?.dateTime !== undefined || e.start?.date !== undefined;
}

function timed(start: string, end: string | undefined) {
  const s = new Date(start);
  const e = end === undefined ? null : new Date(end);
  return {
    dueAt: s.toISOString(),
    endAt: e === null ? null : e.toISOString(),
    allDay: false,
    durationMinutes: lengthMinutes(s, e),
  };
}

export function eventToActivityFields(e: GoogleCalendarEvent): EventActivityFields {
  const summary = clip(e.summary?.trim() ?? "");
  const location = clip(e.location?.trim() ?? "");
  const start = e.start?.dateTime;
  const when =
    start === undefined
      ? {
          dueAt: composeDueAtIso(e.start?.date ?? "", ""),
          endAt: null,
          allDay: true,
          durationMinutes: null,
        }
      : timed(start, e.end?.dateTime);
  return {
    subject: summary === "" ? UNTITLED_MEETING : summary,
    ...when,
    location: location === "" ? null : location,
    videoCallUrl: meetLinkOf(e),
  };
}

export function eventGuestEmails(e: GoogleCalendarEvent): string[] {
  const people = [...(e.attendees ?? []), ...(e.organizer === undefined ? [] : [e.organizer])];
  const emails = people
    .filter((p) => p.self !== true && p.resource !== true && p.email !== undefined)
    .map((p) => (p.email ?? "").trim().toLowerCase())
    .filter((a) => a.length > 0);
  return [...new Set(emails)];
}
