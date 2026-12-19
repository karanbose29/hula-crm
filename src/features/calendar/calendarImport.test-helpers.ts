import { eq } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { calendarAccounts, deals, persons, pipelines, stages } from "@/db/schema";
import type { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { ok } from "@/types/result";
import { type CalendarClient, makeCalendarClient } from "./googleCalendarClient";
import type { FakeCalendarServer } from "./googleCalendarFakeServer";
import type { GoogleCalendarEvent } from "./googleCalendarSchemas";

export type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];

export const NOW = new Date("2026-12-19T12:00:00Z");
export const ME = "me@example.com";
export const BUYER = "buyer@acme.com";

export interface Seeded {
  userId: string;
  accountId: string;
  personId: string;
  dealId: string;
}

export async function seedPerson(
  db: Db,
  ownerId: string,
  email: string,
  visibilityLevel: "owner" | "all" = "all",
): Promise<string> {
  const [p] = await db
    .insert(persons)
    .values({ name: email, primaryEmail: email, ownerId, visibilityLevel })
    .returning({ id: persons.id });
  if (p === undefined) throw new AppError(ERROR_IDS.DB_INSERT_FAILED, "person seed failed");
  return p.id;
}

export async function seedOpenDeal(db: Db, ownerId: string, personId: string): Promise<string> {
  const [pipe] = await db
    .insert(pipelines)
    .values({ name: `p-${Math.random()}` })
    .returning();
  if (pipe === undefined) throw new AppError(ERROR_IDS.DB_INSERT_FAILED, "pipeline seed failed");
  const [stage] = await db
    .insert(stages)
    .values({ name: "Lead In", pipelineId: pipe.id, order: 0 })
    .returning();
  if (stage === undefined) throw new AppError(ERROR_IDS.DB_INSERT_FAILED, "stage seed failed");
  const [d] = await db
    .insert(deals)
    .values({
      title: "Acme order",
      pipelineId: pipe.id,
      stageId: stage.id,
      personId,
      ownerId,
      visibilityLevel: "all",
      status: "open",
    })
    .returning({ id: deals.id });
  if (d === undefined) throw new AppError(ERROR_IDS.DB_INSERT_FAILED, "deal seed failed");
  return d.id;
}

export async function seedCalendarOwner(db: Db): Promise<Seeded> {
  const user = await seedUser(db, { email: ME });
  const [account] = await db
    .insert(calendarAccounts)
    .values({ userId: user.id, emailAddress: ME })
    .returning();
  if (account === undefined) throw new AppError(ERROR_IDS.DB_INSERT_FAILED, "account seed failed");
  const personId = await seedPerson(db, user.id, BUYER);
  const dealId = await seedOpenDeal(db, user.id, personId);
  return { userId: user.id, accountId: account.id, personId, dealId };
}

export async function accountRow(db: Db, accountId: string) {
  const [row] = await db.select().from(calendarAccounts).where(eq(calendarAccounts.id, accountId));
  if (row === undefined) throw new AppError(ERROR_IDS.DB_INSERT_FAILED, "account missing");
  return row;
}

export function fakeClient(fake: FakeCalendarServer): CalendarClient {
  return makeCalendarClient({
    baseUrl: fake.url,
    accessToken: () => Promise.resolve(ok(fake.accessToken)),
  });
}

export function meeting(over: Partial<GoogleCalendarEvent> = {}): GoogleCalendarEvent {
  return {
    id: "evt-1",
    status: "confirmed",
    updated: "2026-12-18T09:00:00Z",
    summary: "Costing call",
    start: { dateTime: "2026-12-22T10:00:00Z" },
    end: { dateTime: "2026-12-22T10:30:00Z" },
    hangoutLink: "https://meet.google.com/abc-defg-hij",
    organizer: { email: ME, self: true },
    attendees: [{ email: ME, self: true }, { email: BUYER }],
    ...over,
  };
}
