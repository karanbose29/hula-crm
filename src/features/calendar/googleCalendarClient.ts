import { CALENDAR_MAX_PAGES, CALENDAR_PAGE_SIZE } from "@/constants/calendar";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok, type Result } from "@/types/result";
import { type GoogleCalendarEvent, googleCalendarEventPageSchema } from "./googleCalendarSchemas";

export interface ListEventsArgs {
  timeMin: Date;
  timeMax: Date;
  updatedMin?: Date;
  signal: AbortSignal;
}

export interface CalendarClient {
  listEvents(args: ListEventsArgs): Promise<Result<GoogleCalendarEvent[], AppError>>;
}

export interface CalendarClientDeps {
  baseUrl: string;
  accessToken: (signal: AbortSignal) => Promise<Result<string, AppError>>;
}

function pageUrl(baseUrl: string, args: ListEventsArgs, pageToken: string | undefined): string {
  const q = new URLSearchParams({
    singleEvents: "true",
    showDeleted: "true",
    maxResults: String(CALENDAR_PAGE_SIZE),
    timeMin: args.timeMin.toISOString(),
    timeMax: args.timeMax.toISOString(),
  });
  if (args.updatedMin !== undefined) q.set("updatedMin", args.updatedMin.toISOString());
  if (pageToken !== undefined) q.set("pageToken", pageToken);
  return `${baseUrl}/calendars/primary/events?${q.toString()}`;
}

async function fetchPage(
  url: string,
  token: string,
  signal: AbortSignal,
): Promise<Result<{ items: GoogleCalendarEvent[]; next: string | undefined }, AppError>> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal });
  signal.throwIfAborted();
  if (!res.ok) {
    return err(
      new AppError(ERROR_IDS.CALENDAR_API_FAILED, "calendar events list failed", {
        status: res.status,
      }),
    );
  }
  const parsed = googleCalendarEventPageSchema.safeParse(await res.json());
  signal.throwIfAborted();
  if (!parsed.success) {
    return err(new AppError(ERROR_IDS.CALENDAR_RESPONSE_INVALID, "calendar events invalid", {}));
  }
  return ok({ items: parsed.data.items, next: parsed.data.nextPageToken });
}

export function makeCalendarClient(deps: CalendarClientDeps): CalendarClient {
  return {
    async listEvents(args) {
      const token = await deps.accessToken(args.signal);
      if (!token.ok) return token;
      const all: GoogleCalendarEvent[] = [];
      let pageToken: string | undefined;
      for (let page = 0; page < CALENDAR_MAX_PAGES; page++) {
        const r = await fetchPage(pageUrl(deps.baseUrl, args, pageToken), token.value, args.signal);
        if (!r.ok) return r;
        all.push(...r.value.items);
        pageToken = r.value.next;
        if (pageToken === undefined) return ok(all);
      }
      return err(new AppError(ERROR_IDS.CALENDAR_API_FAILED, "calendar has too many pages", {}));
    },
  };
}
