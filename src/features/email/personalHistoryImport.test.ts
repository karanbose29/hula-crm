import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { deals, persons } from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { ok } from "@/types/result";
import type { ListBackfillThreads } from "./gmailBackfill";
import { FakeGmailClient } from "./gmailFake";
import type { ReadThreadMetadata } from "./gmailThreadMetadata";
import { runPersonalHistoryPage } from "./personalHistoryImport";
import { gmailProvider } from "./provider/gmailProvider";
import { enqueuePendingBackfill } from "./teamBackfillJobs";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;
beforeAll(async () => {
  ctx = await makeTestDb();
});
afterAll(async () => {
  await ctx.close();
});

interface SeedMessage {
  id: string;
  threadId: string;
  from: string;
  to: string;
  date: string;
  labelIds?: string[];
}

function seedMailbox(messages: SeedMessage[]): {
  gmail: FakeGmailClient;
  readThread: ReadThreadMetadata;
  threadIds: string[];
} {
  const gmail = new FakeGmailClient();
  const byThread = new Map<string, SeedMessage[]>();
  for (const m of messages) {
    gmail.messages.set(m.id, {
      id: m.id,
      threadId: m.threadId,
      labelIds: m.labelIds ?? ["INBOX"],
      payload: {
        headers: [
          { name: "From", value: m.from },
          { name: "To", value: m.to },
          { name: "Subject", value: `subject ${m.threadId}` },
          { name: "Date", value: m.date },
        ],
      },
    });
    byThread.set(m.threadId, [...(byThread.get(m.threadId) ?? []), m]);
  }
  const readThread: ReadThreadMetadata = ({ id, signal }) => {
    signal.throwIfAborted();
    const list = byThread.get(id) ?? [];
    return Promise.resolve(
      ok({
        id,
        messages: list.map((m) => ({
          id: m.id,
          labelIds: m.labelIds ?? ["INBOX"],
          fromEmail: m.from,
          participants: [m.from, m.to],
        })),
      }),
    );
  };
  return { gmail, readThread, threadIds: [...byThread.keys()] };
}

async function seedPersonalMailbox(): Promise<{ accountId: string; userId: string; own: string }> {
  const own = `${randomUUID()}@example.com`;
  const user = await seedUser(ctx.db, { email: own });
  const row = (
    await ctx.db.execute(
      sql`INSERT INTO email_accounts (user_id, email_address, last_history_id) VALUES (${user.id}, ${own}, '500') RETURNING id`,
    )
  ).rows[0] as { id: string };
  return { accountId: row.id, userId: user.id, own };
}

async function seedContact(ownerId: string, primary: string, extra: string[] = []) {
  const [p] = await ctx.db
    .insert(persons)
    .values({
      name: "Buyer",
      primaryEmail: primary,
      emails: extra.map((value) => ({ label: "email 2", value, primary: false })),
      ownerId,
      visibilityLevel: "all",
    })
    .returning({ id: persons.id });
  if (p === undefined) throw new Error("person seed failed");
  return p;
}

it("imports every old thread with a CRM contact into the archive and skips the rest", async () => {
  const signal = AbortSignal.timeout(8000);
  const { accountId, userId, own } = await seedPersonalMailbox();
  const buyer = await seedContact(userId, "buyer@brand.com", ["buyer.alt@brand.com"]);
  const old = "Mon, 05 Jan 2015 10:00:00 GMT";
  const { gmail, readThread, threadIds } = seedMailbox([
    { id: "in-1", threadId: "t-inbound", from: "buyer@brand.com", to: own, date: old },
    {
      id: "out-1",
      threadId: "t-sent",
      from: own,
      to: "buyer.alt@brand.com",
      date: old,
      labelIds: ["SENT"],
    },
    { id: "spam-1", threadId: "t-stranger", from: "promo@shop.com", to: own, date: old },
    {
      id: "trash-1",
      threadId: "t-trash",
      from: "buyer@brand.com",
      to: own,
      date: old,
      labelIds: ["TRASH"],
    },
  ]);
  const queries: string[] = [];
  const listThreads: ListBackfillThreads = ({ q, pageToken, signal }) => {
    signal.throwIfAborted();
    queries.push(q);
    return Promise.resolve(
      ok(
        pageToken === undefined
          ? { threads: threadIds.slice(0, 2).map((id) => ({ id })), nextPageToken: "p2" }
          : { threads: threadIds.slice(2).map((id) => ({ id })) },
      ),
    );
  };
  const args = { accountId, provider: gmailProvider(gmail), listThreads, readThread, signal };
  expect(await runPersonalHistoryPage(ctx.db, args)).toEqual({ ok: true, value: { done: false } });
  expect(await runPersonalHistoryPage(ctx.db, args)).toEqual({ ok: true, value: { done: true } });
  expect(queries[0]).not.toContain("in:inbox");

  const threads = (
    await ctx.db.execute(
      sql`SELECT gmail_thread_id, person_id, archived_at FROM email_threads WHERE account_id=${accountId} ORDER BY gmail_thread_id`,
    )
  ).rows as { gmail_thread_id: string; person_id: string | null; archived_at: Date | null }[];
  expect(threads.map((t) => t.gmail_thread_id)).toEqual(["t-inbound", "t-sent"]);
  expect(threads.every((t) => t.person_id === buyer.id)).toBe(true);
  expect(threads.every((t) => t.archived_at !== null)).toBe(true);
  const status = (
    await ctx.db.execute(sql`SELECT backfill_status FROM email_accounts WHERE id=${accountId}`)
  ).rows[0] as { backfill_status: string };
  expect(status.backfill_status).toBe("done");
});

it("leaves a thread already synced into the CRM inbox where it is", async () => {
  const signal = AbortSignal.timeout(8000);
  const { accountId, userId, own } = await seedPersonalMailbox();
  await seedContact(userId, "live@brand.com");
  await ctx.db.execute(
    sql`INSERT INTO email_threads (gmail_thread_id, account_id, last_message_at) VALUES ('t-live', ${accountId}, now())`,
  );
  const { gmail, readThread } = seedMailbox([
    {
      id: "live-1",
      threadId: "t-live",
      from: "live@brand.com",
      to: own,
      date: "Mon, 05 Jan 2015 10:00:00 GMT",
    },
  ]);
  const listThreads: ListBackfillThreads = () =>
    Promise.resolve(ok({ threads: [{ id: "t-live" }] }));
  await runPersonalHistoryPage(ctx.db, {
    accountId,
    provider: gmailProvider(gmail),
    listThreads,
    readThread,
    signal,
  });
  const row = (
    await ctx.db.execute(
      sql`SELECT archived_at FROM email_threads WHERE account_id=${accountId} AND gmail_thread_id='t-live'`,
    )
  ).rows[0] as { archived_at: Date | null };
  expect(row.archived_at).toBeNull();
});

it("does not raise new-email notifications for old imported emails on a deal", async () => {
  const signal = AbortSignal.timeout(8000);
  const { accountId, userId, own } = await seedPersonalMailbox();
  const buyer = await seedContact(userId, "dealbuyer@brand.com");
  const { pipeline, stages } = await seedPipelineWithStages(ctx.db, ["Lead"]);
  const stage = stages[0];
  if (stage === undefined) throw new Error("stage seed failed");
  const [deal] = await ctx.db
    .insert(deals)
    .values({
      title: "Order",
      pipelineId: pipeline.id,
      stageId: stage.id,
      personId: buyer.id,
      ownerId: userId,
      visibilityLevel: "all",
      status: "open",
    })
    .returning({ id: deals.id });
  if (deal === undefined) throw new Error("deal seed failed");
  const { gmail, readThread } = seedMailbox([
    {
      id: "deal-1",
      threadId: "t-deal",
      from: "dealbuyer@brand.com",
      to: own,
      date: "Mon, 05 Jan 2015 10:00:00 GMT",
    },
  ]);
  const listThreads: ListBackfillThreads = () =>
    Promise.resolve(ok({ threads: [{ id: "t-deal" }] }));
  await runPersonalHistoryPage(ctx.db, {
    accountId,
    provider: gmailProvider(gmail),
    listThreads,
    readThread,
    signal,
  });
  const linked = (
    await ctx.db.execute(sql`SELECT deal_id FROM email_threads WHERE account_id=${accountId}`)
  ).rows[0] as { deal_id: string | null };
  expect(linked.deal_id).toBe(deal.id);
  expect(
    (await ctx.db.execute(sql`SELECT 1 FROM notifications WHERE user_id=${userId}`)).rows,
  ).toHaveLength(0);
});

it("queues the history import for a connected personal mailbox until it is done", async () => {
  const signal = AbortSignal.timeout(8000);
  const { accountId } = await seedPersonalMailbox();
  const queued: string[] = [];
  const enqueue = (id: string, s: AbortSignal): Promise<void> => {
    s.throwIfAborted();
    queued.push(id);
    return Promise.resolve();
  };
  await enqueuePendingBackfill(ctx.db, accountId, enqueue, signal);
  expect(queued).toEqual([accountId]);
  await ctx.db.execute(sql`UPDATE email_accounts SET backfill_status='done' WHERE id=${accountId}`);
  await enqueuePendingBackfill(ctx.db, accountId, enqueue, signal);
  expect(queued).toEqual([accountId]);
});
