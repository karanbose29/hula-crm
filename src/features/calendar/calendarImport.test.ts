import { eq, isNull, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { activities, activityGuests, activityTypes, calendarEventLinks } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { syncCalendarAccount } from "./calendarImport";
import {
  accountRow,
  BUYER,
  type Db,
  fakeClient,
  ME,
  meeting,
  NOW,
  seedCalendarOwner,
  seedPerson,
} from "./calendarImport.test-helpers";
import { type FakeCalendarServer, startFakeCalendarServer } from "./googleCalendarFakeServer";

const signal = new AbortController().signal;
let fake: FakeCalendarServer;

beforeEach(async () => {
  fake = await startFakeCalendarServer({ pageSize: 50 });
});
afterEach(async () => {
  await fake.close();
});

function run(db: Db, accountId: string, now = NOW) {
  return syncCalendarAccount(db, { accountId, client: fakeClient(fake), now, signal });
}

async function liveActivities(db: Db) {
  return db.select().from(activities).where(isNull(activities.deletedAt));
}

describe("importing Google Calendar meetings", () => {
  it("adds a meeting with a CRM contact to the contact and their only open deal", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      fake.seed(meeting());
      const r = await run(db, s.accountId);
      expect(r.ok).toBe(true);
      const [a] = await liveActivities(db);
      const [meetingType] = await db
        .select()
        .from(activityTypes)
        .where(eq(activityTypes.key, "meeting"));
      expect(a).toMatchObject({
        subject: "Costing call",
        typeId: meetingType?.id,
        personId: s.personId,
        dealId: s.dealId,
        ownerId: s.userId,
        assigneeId: s.userId,
        videoCallUrl: "https://meet.google.com/abc-defg-hij",
        done: false,
        durationMinutes: 30,
      });
      expect(a?.dueAt?.toISOString()).toBe("2026-12-22T10:00:00.000Z");
    });
  });

  it("leaves out meetings with no CRM contact", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      fake.seed(
        meeting({
          id: "internal",
          attendees: [{ email: ME, self: true }, { email: "riya@example.com" }],
        }),
      );
      fake.seed(meeting({ id: "stranger", attendees: [{ email: "someone@else.com" }] }));
      await run(db, s.accountId);
      expect(await liveActivities(db)).toHaveLength(0);
    });
  });

  it("leaves out a contact the calendar owner cannot see", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      const other = await seedUser(db, { email: "other@example.com" });
      await seedPerson(db, other.id, "private@client.com", "owner");
      fake.seed(meeting({ attendees: [{ email: "private@client.com" }] }));
      await run(db, s.accountId);
      expect(await liveActivities(db)).toHaveLength(0);
    });
  });

  it("leaves out out-of-office and focus time", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      fake.seed(meeting({ id: "ooo", eventType: "outOfOffice" }));
      await run(db, s.accountId);
      expect(await liveActivities(db)).toHaveLength(0);
    });
  });

  it("adds other contacts on the invite as guests", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      const agent = await seedPerson(db, s.userId, "agent@trade.com");
      fake.seed(meeting({ attendees: [{ email: BUYER }, { email: "agent@trade.com" }] }));
      await run(db, s.accountId);
      const [a] = await liveActivities(db);
      if (a === undefined) throw new Error("not imported");
      const guests = await db
        .select()
        .from(activityGuests)
        .where(eq(activityGuests.activityId, a.id));
      expect(guests.map((g) => g.personId).sort()).toEqual([agent, s.personId].sort());
    });
  });

  it("marks a meeting that has already ended as done", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      fake.seed(
        meeting({
          start: { dateTime: "2026-12-01T10:00:00Z" },
          end: { dateTime: "2026-12-01T11:00:00Z" },
        }),
      );
      await run(db, s.accountId);
      const [a] = await liveActivities(db);
      expect(a?.done).toBe(true);
      expect(a?.doneAt?.toISOString()).toBe("2026-12-01T11:00:00.000Z");
    });
  });

  it("does not add the same meeting twice", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      fake.seed(meeting());
      await run(db, s.accountId);
      await run(db, s.accountId, new Date(NOW.getTime() + 120_000));
      expect(await liveActivities(db)).toHaveLength(1);
      expect(await db.select().from(calendarEventLinks)).toHaveLength(1);
    });
  });

  it("follows a meeting that moved or was renamed in Google", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      fake.seed(meeting());
      await run(db, s.accountId);
      fake.seed(
        meeting({
          updated: "2026-12-19T12:01:00Z",
          summary: "Costing call, moved",
          start: { dateTime: "2026-12-23T09:00:00Z" },
          end: { dateTime: "2026-12-23T10:00:00Z" },
        }),
      );
      await run(db, s.accountId, new Date(NOW.getTime() + 120_000));
      const [a] = await liveActivities(db);
      expect(a?.subject).toBe("Costing call, moved");
      expect(a?.dueAt?.toISOString()).toBe("2026-12-23T09:00:00.000Z");
      expect(a?.durationMinutes).toBe(60);
    });
  });

  it("stops following a meeting whose activity was given to someone else", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      const other = await seedUser(db, { email: "riya@example.com" });
      fake.seed(meeting());
      await run(db, s.accountId);
      await db.update(activities).set({ ownerId: other.id, assigneeId: other.id });
      fake.seed(meeting({ updated: "2026-12-19T12:01:00Z", summary: "Renamed" }));
      const r = await run(db, s.accountId, new Date(NOW.getTime() + 120_000));
      expect(r.ok).toBe(true);
      const [a] = await liveActivities(db);
      expect(a?.subject).toBe("Costing call");
    });
  });

  it("removes the activity when the meeting is cancelled in Google", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      fake.seed(meeting());
      await run(db, s.accountId);
      fake.seed(meeting({ status: "cancelled", updated: "2026-12-19T12:01:00Z" }));
      await run(db, s.accountId, new Date(NOW.getTime() + 120_000));
      expect(await liveActivities(db)).toHaveLength(0);
      expect(await db.select().from(calendarEventLinks)).toHaveLength(0);
    });
  });

  it("keeps an imported activity that now belongs to someone else when cancelled", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      const other = await seedUser(db, { email: "riya@example.com" });
      fake.seed(meeting());
      await run(db, s.accountId);
      await db.update(activities).set({ ownerId: other.id });
      fake.seed(meeting({ status: "cancelled", updated: "2026-12-19T12:01:00Z" }));
      const r = await run(db, s.accountId, new Date(NOW.getTime() + 120_000));
      expect(r.ok).toBe(true);
      expect(await liveActivities(db)).toHaveLength(1);
      expect(await db.select().from(calendarEventLinks)).toHaveLength(0);
    });
  });

  it("ignores a cancelled meeting it never imported", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      fake.seed(meeting({ status: "cancelled" }));
      const r = await run(db, s.accountId);
      expect(r.ok).toBe(true);
      expect(await db.select().from(activities)).toHaveLength(0);
    });
  });
});

describe("what each run asks Google for", () => {
  it("first reads 90 days back and 90 days ahead, then only what changed", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      fake.seed(meeting());
      await run(db, s.accountId);
      const first = fake.requests()[0]?.searchParams;
      expect(first?.get("timeMin")).toBe("2026-09-20T12:00:00.000Z");
      expect(first?.get("timeMax")).toBe("2027-03-19T12:00:00.000Z");
      expect(first?.get("updatedMin")).toBeNull();

      await run(db, s.accountId, new Date(NOW.getTime() + 120_000));
      const second = fake.requests().at(-1)?.searchParams;
      expect(second?.get("updatedMin")).toBe("2026-12-18T08:55:00.000Z");
    });
  });

  it("reads the whole window again once a day", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      await run(db, s.accountId);
      await run(db, s.accountId, new Date(NOW.getTime() + 25 * 3_600_000));
      expect(fake.requests().at(-1)?.searchParams.get("updatedMin")).toBeNull();
    });
  });

  it("records when it last synced", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      await run(db, s.accountId);
      const row = await accountRow(db, s.accountId);
      expect(row.lastSyncAt?.toISOString()).toBe(NOW.toISOString());
      expect(row.lastErrorId).toBeNull();
    });
  });
});

describe("when Google fails", () => {
  it("keeps what was imported and records the error on the connection", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      fake.seed(meeting());
      await run(db, s.accountId);
      fake.failNext(500);
      const r = await run(db, s.accountId, new Date(NOW.getTime() + 120_000));
      expect(!r.ok && r.error.id).toBe("E_CAL_004");
      expect(await liveActivities(db)).toHaveLength(1);
      const row = await accountRow(db, s.accountId);
      expect(row.lastErrorId).toBe("E_CAL_004");
      expect(row.lastSyncAt?.toISOString()).toBe(NOW.toISOString());
    });
  });

  it("does nothing for a disconnected calendar", async () => {
    await withTestDb(async (db) => {
      const s = await seedCalendarOwner(db);
      await db.execute(
        sql`UPDATE calendar_accounts SET status='disconnected' WHERE id=${s.accountId}`,
      );
      fake.seed(meeting());
      await run(db, s.accountId);
      expect(fake.requests()).toHaveLength(0);
      expect(await liveActivities(db)).toHaveLength(0);
    });
  });
});
