export const CALENDAR_ACCOUNT_STATUS = ["connected", "error", "disconnected"] as const;
export type CalendarAccountStatus = (typeof CALENDAR_ACCOUNT_STATUS)[number];

export const CALENDAR_EVENTS_SCOPE = "https://www.googleapis.com/auth/calendar.events";
export const CALENDAR_OAUTH_SCOPES = ["openid", "email", CALENDAR_EVENTS_SCOPE] as const;
export const CALENDAR_OAUTH_CALLBACK_PATH = "/api/calendar/oauth/callback";
export const CALENDAR_OAUTH_STATE_COOKIE = "calendar_oauth_state";
export const GOOGLE_AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_CALENDAR_API_BASE = "https://www.googleapis.com/calendar/v3";
export const CALENDAR_PAGE_SIZE = 250;
export const CALENDAR_MAX_PAGES = 40;
export const UNTITLED_MEETING = "Untitled meeting";
export const SKIPPED_EVENT_TYPES: readonly string[] = [
  "outOfOffice",
  "focusTime",
  "workingLocation",
  "birthday",
];
export const MEETING_ACTIVITY_TYPE_KEY = "meeting";
export const CALENDAR_WINDOW_DAYS = 90;
export const CALENDAR_FULL_RESCAN_HOURS = 24;
export const CALENDAR_CURSOR_OVERLAP_MINUTES = 5;
export const CALENDAR_SYNC_CRON = "*/2 * * * *";
export const CALENDAR_ACCOUNT_SYNC_TIMEOUT_MS = 60_000;
