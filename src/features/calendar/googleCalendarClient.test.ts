import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/constants/errorIds";
import { err, ok } from "@/types/result";
import { makeCalendarClient } from "./googleCalendarClient";
import { type FakeCalendarServer, startFakeCalendarServer } from "./googleCalendarFakeServer";

const signal = new AbortController().signal;
let fake: FakeCalendarServer;

beforeEach(async () => {
  fake = await startFakeCalendarServer({ pageSize: 2 });
});
afterEach(async () => {
  await fake.close();
});

function client(token = "fake-access-token") {
  return makeCalendarClient({
    baseUrl: fake.url,
    accessToken: () => Promise.resolve(ok(token)),
  });
}

function event(id: string, start: string, updated = "2026-12-01T00:00:00Z") {
  return {
    id,
    status: "confirmed" as const,
    updated,
    summary: id,
    start: { dateTime: start },
    end: { dateTime: start },
  };
}

const window = {
  timeMin: new Date("2026-09-01T00:00:00Z"),
  timeMax: new Date("2027-03-01T00:00:00Z"),
};

describe("Google Calendar client", () => {
  it("reads every page of events in the window", async () => {
    for (const id of ["a", "b", "c"]) fake.seed(event(id, "2026-12-10T10:00:00Z"));
    fake.seed(event("old", "2026-01-10T10:00:00Z"));
    const r = await client().listEvents({ ...window, signal });
    expect(r.ok && r.value.map((e) => e.id).sort()).toEqual(["a", "b", "c"]);
  });

  it("asks for single meetings, cancellations included, from the main calendar", async () => {
    await client().listEvents({ ...window, signal });
    const q = fake.requests()[0]?.searchParams;
    expect(fake.requests()[0]?.pathname).toBe("/calendars/primary/events");
    expect(q?.get("singleEvents")).toBe("true");
    expect(q?.get("showDeleted")).toBe("true");
    expect(q?.get("timeMin")).toBe("2026-09-01T00:00:00.000Z");
    expect(q?.get("timeMax")).toBe("2027-03-01T00:00:00.000Z");
    expect(q?.get("updatedMin")).toBeNull();
  });

  it("asks only for changes since the last run when given a cursor", async () => {
    fake.seed(event("before", "2026-12-10T10:00:00Z", "2026-11-01T00:00:00Z"));
    fake.seed(event("after", "2026-12-10T10:00:00Z", "2026-12-15T00:00:00Z"));
    const r = await client().listEvents({
      ...window,
      updatedMin: new Date("2026-12-01T00:00:00Z"),
      signal,
    });
    expect(r.ok && r.value.map((e) => e.id)).toEqual(["after"]);
  });

  it("reports a Google error as a calendar API failure", async () => {
    fake.failNext(500);
    const r = await client().listEvents({ ...window, signal });
    expect(!r.ok && r.error.id).toBe("E_CAL_004");
  });

  it("reports a reply it cannot read as invalid", async () => {
    fake.setRawBody({ items: [{ nope: true }] });
    const r = await client().listEvents({ ...window, signal });
    expect(!r.ok && r.error.id).toBe("E_CAL_006");
  });

  it("passes on a failure to get an access token without calling Google", async () => {
    const c = makeCalendarClient({
      baseUrl: fake.url,
      accessToken: () => Promise.resolve(err(new AppError("E_CAL_005", "revoked"))),
    });
    const r = await c.listEvents({ ...window, signal });
    expect(!r.ok && r.error.id).toBe("E_CAL_005");
    expect(fake.requests()).toHaveLength(0);
  });
});
