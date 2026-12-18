import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { persons } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { purgeStaleUnlinkedThreads } from "./unlinkedRetention";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;
beforeAll(async () => {
  ctx = await makeTestDb();
});
afterAll(async () => {
  await ctx.close();
});

const DAY_MS = 86_400_000;
const now = new Date("2026-12-18T00:00:00Z");
const daysAgo = (n: number): Date => new Date(now.getTime() - n * DAY_MS);

async function seedPersonalAccount(): Promise<{ accountId: string; userId: string }> {
  const user = await seedUser(ctx.db);
  const row = (
    await ctx.db.execute(
      sql`INSERT INTO email_accounts (user_id, email_address) VALUES (${user.id}, ${`${randomUUID()}@example.com`}) RETURNING id`,
    )
  ).rows[0] as { id: string };
  return { accountId: row.id, userId: user.id };
}

async function seedTeamAccount(): Promise<string> {
  const row = (
    await ctx.db.execute(
      sql`INSERT INTO email_accounts (kind, email_address) VALUES ('team', ${`${randomUUID()}@example.com`}) RETURNING id`,
    )
  ).rows[0] as { id: string };
  return row.id;
}

async function seedThread(
  accountId: string,
  lastMessageAt: Date,
  link: { personId?: string; dealId?: string; leadId?: string } = {},
): Promise<string> {
  const thread = (
    await ctx.db.execute(
      sql`INSERT INTO email_threads (gmail_thread_id, account_id, person_id, deal_id, lead_id, last_message_at)
        VALUES (${randomUUID()}, ${accountId}, ${link.personId ?? null}, ${link.dealId ?? null}, ${link.leadId ?? null}, ${lastMessageAt})
        RETURNING id`,
    )
  ).rows[0] as { id: string };
  await ctx.db.execute(
    sql`INSERT INTO email_messages (thread_id, account_id, gmail_message_id, direction, from_email, sent_at)
      VALUES (${thread.id}, ${accountId}, ${randomUUID()}, 'inbound', 'stranger@outside.com', ${lastMessageAt})`,
  );
  return thread.id;
}

async function threadExists(id: string): Promise<boolean> {
  const rows = await ctx.db.execute(sql`SELECT 1 FROM email_threads WHERE id=${id}`);
  return rows.rows.length > 0;
}

it("removes a personal mailbox thread left unlinked for more than 14 days, with its messages and read marks", async () => {
  const signal = AbortSignal.timeout(8000);
  const { accountId, userId } = await seedPersonalAccount();
  const stale = await seedThread(accountId, daysAgo(15));
  await ctx.db.execute(
    sql`INSERT INTO email_thread_reads (thread_id, user_id) VALUES (${stale}, ${userId})`,
  );
  const result = await purgeStaleUnlinkedThreads(ctx.db, { now, signal });
  expect(result.deleted).toBeGreaterThanOrEqual(1);
  expect(await threadExists(stale)).toBe(false);
  expect(
    (await ctx.db.execute(sql`SELECT 1 FROM email_messages WHERE thread_id=${stale}`)).rows,
  ).toHaveLength(0);
  expect(
    (await ctx.db.execute(sql`SELECT 1 FROM email_thread_reads WHERE thread_id=${stale}`)).rows,
  ).toHaveLength(0);
});

it("keeps an unlinked thread whose latest message is less than 14 days old", async () => {
  const signal = AbortSignal.timeout(8000);
  const { accountId } = await seedPersonalAccount();
  const fresh = await seedThread(accountId, daysAgo(13));
  await purgeStaleUnlinkedThreads(ctx.db, { now, signal });
  expect(await threadExists(fresh)).toBe(true);
});

it("keeps old threads linked to a contact, a deal or a lead", async () => {
  const signal = AbortSignal.timeout(8000);
  const { accountId, userId } = await seedPersonalAccount();
  const [person] = await ctx.db
    .insert(persons)
    .values({
      name: "Buyer",
      primaryEmail: `${randomUUID()}@brand.com`,
      ownerId: userId,
      visibilityLevel: "all",
    })
    .returning({ id: persons.id });
  if (person === undefined) throw new Error("person seed failed");
  const withPerson = await seedThread(accountId, daysAgo(400), { personId: person.id });
  const withDeal = await seedThread(accountId, daysAgo(400), { dealId: randomUUID() });
  const withLead = await seedThread(accountId, daysAgo(400), { leadId: randomUUID() });
  await purgeStaleUnlinkedThreads(ctx.db, { now, signal });
  expect(await threadExists(withPerson)).toBe(true);
  expect(await threadExists(withDeal)).toBe(true);
  expect(await threadExists(withLead)).toBe(true);
});

it("leaves shared team mailboxes alone", async () => {
  const signal = AbortSignal.timeout(8000);
  const accountId = await seedTeamAccount();
  const teamThread = await seedThread(accountId, daysAgo(60));
  await purgeStaleUnlinkedThreads(ctx.db, { now, signal });
  expect(await threadExists(teamThread)).toBe(true);
});

it("keeps an old unlinked thread that has a draft or an email sent from the CRM", async () => {
  const signal = AbortSignal.timeout(8000);
  const { accountId, userId } = await seedPersonalAccount();
  const withDraft = await seedThread(accountId, daysAgo(30));
  await ctx.db.execute(
    sql`INSERT INTO email_drafts (account_id, author_user_id, thread_id) VALUES (${accountId}, ${userId}, ${withDraft})`,
  );
  const withSend = await seedThread(accountId, daysAgo(30));
  await ctx.db.execute(
    sql`INSERT INTO email_send_attempts (idempotency_key, message_id_header, account_id, thread_id, payload, status)
      VALUES (${randomUUID()}, ${`<${randomUUID()}@example.com>`}, ${accountId}, ${withSend}, '{}'::jsonb, 'sent')`,
  );
  await purgeStaleUnlinkedThreads(ctx.db, { now, signal });
  expect(await threadExists(withDraft)).toBe(true);
  expect(await threadExists(withSend)).toBe(true);
});
