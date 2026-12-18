import { sql } from "drizzle-orm";
import { PERSONAL_HISTORY_QUERY, PERSONAL_HISTORY_SKIPPED_LABELS } from "@/constants/email";
import type { AppError } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { ok, type Result } from "@/types/result";
import { applyMessageIds } from "./applyMessages";
import { recordBackfillFailure } from "./backfillFailure";
import type { ListBackfillThreads } from "./gmailBackfill";
import type { ReadThreadMetadata, ThreadMetadata } from "./gmailThreadMetadata";
import { resolveLink } from "./linking";
import { type MailboxVisibility, mailboxVisibility } from "./mailboxVisibility";
import type { MailProvider } from "./provider/types";

interface ImportArgs {
  accountId: string;
  provider: MailProvider;
  listThreads: ListBackfillThreads;
  readThread: ReadThreadMetadata;
  signal: AbortSignal;
}

async function startImport(db: Db, accountId: string, signal: AbortSignal): Promise<Date | null> {
  const rows = await db.execute(sql`UPDATE email_accounts
    SET backfill_status='running', backfill_error_id=NULL, backfill_started_at=COALESCE(backfill_started_at, now())
    WHERE id=${accountId} AND kind='personal' AND status<>'disconnected' AND provider='gmail'
      AND last_history_id IS NOT NULL AND backfill_status IS DISTINCT FROM 'done'
    RETURNING backfill_started_at, backfill_page_token`);
  signal.throwIfAborted();
  const row = rows.rows[0] as { backfill_started_at: string } | undefined;
  return row === undefined ? null : new Date(row.backfill_started_at);
}

async function importThread(
  db: Db,
  args: ImportArgs & { visible: MailboxVisibility; startedAt: Date },
  thread: ThreadMetadata,
): Promise<Result<void, AppError>> {
  const kept = thread.messages.filter(
    (m) => !m.labelIds.some((l) => PERSONAL_HISTORY_SKIPPED_LABELS.includes(l)),
  );
  const first = kept[0];
  if (first === undefined) return ok(undefined);
  const link = await resolveLink(
    db,
    {
      visible: args.visible,
      participants: [...new Set(kept.flatMap((m) => m.participants))],
      fromEmail: first.fromEmail,
    },
    args.signal,
  );
  if (link.kind !== "linked") return ok(undefined);
  const existing = await db.execute(
    sql`SELECT 1 FROM email_threads WHERE account_id=${args.accountId} AND gmail_thread_id=${thread.id}`,
  );
  args.signal.throwIfAborted();
  const applied = await applyMessageIds(
    {
      db,
      accountId: args.accountId,
      provider: args.provider,
      signal: args.signal,
      importedAt: args.startedAt,
    },
    kept.map((m) => m.id),
  );
  if (!applied.ok) return applied;
  const isNew = existing.rows.length === 0;
  await db.execute(sql`UPDATE email_threads
    SET person_id=COALESCE(person_id, ${link.personId}::uuid),
        deal_id=COALESCE(deal_id, ${link.dealId}::uuid),
        archived_at=${isNew ? sql`COALESCE(archived_at, now())` : sql`archived_at`}
    WHERE account_id=${args.accountId} AND gmail_thread_id=${thread.id}`);
  args.signal.throwIfAborted();
  return ok(undefined);
}

export async function runPersonalHistoryPage(
  db: Db,
  args: ImportArgs,
): Promise<Result<{ done: boolean }, AppError>> {
  const { accountId, signal } = args;
  signal.throwIfAborted();
  const startedAt = await startImport(db, accountId, signal);
  if (startedAt === null) return ok({ done: true });
  const tokenRow = (
    await db.execute(sql`SELECT backfill_page_token FROM email_accounts WHERE id=${accountId}`)
  ).rows[0] as { backfill_page_token: string | null } | undefined;
  signal.throwIfAborted();
  const page = await args.listThreads({
    q: PERSONAL_HISTORY_QUERY,
    pageToken: tokenRow?.backfill_page_token ?? undefined,
    signal,
  });
  if (!page.ok) return recordBackfillFailure(db, accountId, page, signal);
  const visible = await mailboxVisibility(db, accountId, signal);
  for (const listed of page.value.threads) {
    const thread = await args.readThread({ id: listed.id, signal });
    if (!thread.ok) return recordBackfillFailure(db, accountId, thread, signal);
    const imported = await importThread(db, { ...args, visible, startedAt }, thread.value);
    if (!imported.ok) return recordBackfillFailure(db, accountId, imported, signal);
  }
  const done = page.value.nextPageToken === undefined;
  await db.execute(
    sql`UPDATE email_accounts SET backfill_page_token=${page.value.nextPageToken ?? null}, backfill_status=${done ? "done" : "running"}, backfill_error_id=NULL WHERE id=${accountId}`,
  );
  signal.throwIfAborted();
  return ok({ done });
}
