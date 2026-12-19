import { describe, expect, it } from "vitest";
import { composeDueAtIso } from "@/features/activities/activityTime";
import {
  eventGuestEmails,
  eventToActivityFields,
  isSyncableEvent,
  meetLinkOf,
} from "./eventMapping";
import type { GoogleCalendarEvent } from "./googleCalendarSchemas";

function ev(over: Partial<GoogleCalendarEvent> = {}): GoogleCalendarEvent {
  return {
    id: "e1",
    status: "confirmed",
    updated: "2026-12-01T00:00:00Z",
    summary: "Costing call with Acme",
    start: { dateTime: "2026-12-10T10:00:00Z" },
    end: { dateTime: "2026-12-10T10:45:00Z" },
    ...over,
  };
}

describe("Google Meet link", () => {
  it("uses the event's Meet link", () => {
    expect(meetLinkOf(ev({ hangoutLink: "https://meet.google.com/abc-defg-hij" }))).toBe(
      "https://meet.google.com/abc-defg-hij",
    );
  });

  it("falls back to the video entry point of the conference", () => {
    const e = ev({
      conferenceData: {
        entryPoints: [
          { entryPointType: "phone", uri: "tel:+1-555" },
          { entryPointType: "video", uri: "https://meet.google.com/xyz-abcd-efg" },
        ],
      },
    });
    expect(meetLinkOf(e)).toBe("https://meet.google.com/xyz-abcd-efg");
  });

  it("is empty when the meeting has no video call", () => {
    expect(meetLinkOf(ev())).toBeNull();
  });

  it("ignores a link that is not https", () => {
    expect(meetLinkOf(ev({ hangoutLink: "javascript:alert(1)" }))).toBeNull();
  });
});

describe("activity fields from an event", () => {
  it("copies title, times, length and location", () => {
    const f = eventToActivityFields(ev({ location: "Office" }));
    expect(f).toMatchObject({
      subject: "Costing call with Acme",
      dueAt: "2026-12-10T10:00:00.000Z",
      endAt: "2026-12-10T10:45:00.000Z",
      allDay: false,
      durationMinutes: 45,
      location: "Office",
      videoCallUrl: null,
    });
  });

  it("leaves the length empty for a meeting that ends when it starts", () => {
    const f = eventToActivityFields(ev({ end: { dateTime: "2026-12-10T10:00:00Z" } }));
    expect(f.durationMinutes).toBeNull();
  });

  it("shortens a title and location to what an activity holds", () => {
    const f = eventToActivityFields(ev({ summary: "x".repeat(300), location: "y".repeat(300) }));
    expect(f.subject).toHaveLength(255);
    expect(f.location).toHaveLength(255);
  });

  it("names an untitled meeting", () => {
    expect(eventToActivityFields(ev({ summary: "  " })).subject).toBe("Untitled meeting");
  });

  it("stores an all-day event the way the CRM stores an all-day activity", () => {
    const f = eventToActivityFields(
      ev({ start: { date: "2026-12-10" }, end: { date: "2026-12-11" } }),
    );
    expect(f.allDay).toBe(true);
    expect(f.dueAt).toBe(composeDueAtIso("2026-12-10", ""));
    expect(f.endAt).toBeNull();
    expect(f.durationMinutes).toBeNull();
  });

  it("never copies the description", () => {
    const f = eventToActivityFields({
      ...ev(),
      description: "internal notes",
    } as GoogleCalendarEvent);
    expect(JSON.stringify(f)).not.toContain("internal notes");
  });
});

describe("which events sync", () => {
  it("syncs ordinary meetings", () => {
    expect(isSyncableEvent(ev())).toBe(true);
  });

  it("skips out of office, focus time, working location and birthdays", () => {
    for (const eventType of ["outOfOffice", "focusTime", "workingLocation", "birthday"]) {
      expect(isSyncableEvent(ev({ eventType }))).toBe(false);
    }
  });

  it("skips an event with no start time", () => {
    expect(isSyncableEvent(ev({ start: undefined }))).toBe(false);
  });
});

describe("guest addresses", () => {
  it("lists guests and the organizer, but not you or meeting rooms", () => {
    const e = ev({
      organizer: { email: "buyer@acme.com" },
      attendees: [
        { email: "me@example.com", self: true },
        { email: "Buyer@Acme.com" },
        { email: "agent@trade.com" },
        { email: "room-1@resource.calendar.google.com", resource: true },
      ],
    });
    expect(eventGuestEmails(e).sort()).toEqual(["agent@trade.com", "buyer@acme.com"]);
  });
});
