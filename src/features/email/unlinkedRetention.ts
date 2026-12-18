import { sql } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import {
  UNLINKED_THREAD_PURGE_BATCH,
  UNLINKED_THREAD_PURGE_CRON,
  UNLINKED_THREAD_PURGE_TIMEOUT_MS,
  UNLINKED_THREAD_RETENTION_DAYS,
} from "@/constants/email";
import { PGBOSS_QUEUE_EMAIL_UNLINKED_PURGE } from "@/constants/jobNames";
import { MILLISECONDS_PER_DAY } from "@/constants/teamMailbox";
import { type Db, db as defaultDb } from "@/db/client";

async function purgeBatch(db: Db, cutoff: Date, signal: AbortSignal): Promise<number> {
  const removed = await db.transaction(async (tx) => {
    const stale = await tx.execute(sql`
      SELECT t.id FROM email_threads t
        JOIN email_accounts a ON a.id = t.account_id AND a.kind = 'personal'
      WHERE t.person_id IS NULL AND t.deal_id IS NULL AND t.lead_id IS NULL
        AND COALESCE(t.last_message_at, t.created_at) < ${cutoff}
        AND NOT EXISTS (SELECT 1 FROM email_drafts dr WHERE dr.thread_id = t.id)
        AND NOT EXISTS (SELECT 1 FROM email_send_attempts sa WHERE sa.thread_id = t.id)
        AND NOT EXISTS (
          SELECT 1 FROM email_messages m
          WHERE m.thread_id = t.id
            AND (
              EXISTS (SELECT 1 FROM email_tracking_tokens tt WHERE tt.message_id = m.id)
              OR EXISTS (SELECT 1 FROM email_tracking_events te WHERE te.message_id = m.id)
            )
        )
      ORDER BY t.id
      LIMIT ${UNLINKED_THREAD_PURGE_BATCH}
      FOR UPDATE OF t SKIP LOCKED`);
    signal.throwIfAborted();
    const ids = (stale.rows as { id: string }[]).map((r) => r.id);
    if (ids.length === 0) return 0;
    const idList = sql.join(
      ids.map((id) => sql`${id}::uuid`),
      sql`, `,
    );
    await tx.execute(sql`DELETE FROM email_thread_reads WHERE thread_id IN (${idList})`);
    signal.throwIfAborted();
    await tx.execute(sql`DELETE FROM email_threads WHERE id IN (${idList})`);
    signal.throwIfAborted();
    return ids.length;
  });
  signal.throwIfAborted();
  return removed;
}

export async function purgeStaleUnlinkedThreads(
  db: Db,
  args: { now: Date; signal: AbortSignal },
): Promise<{ deleted: number }> {
  args.signal.throwIfAborted();
  const cutoff = new Date(
    args.now.getTime() - UNLINKED_THREAD_RETENTION_DAYS * MILLISECONDS_PER_DAY,
  );
  let deleted = 0;
  for (;;) {
    const removed = await purgeBatch(db, cutoff, args.signal);
    deleted += removed;
    if (removed < UNLINKED_THREAD_PURGE_BATCH) return { deleted };
  }
}

export async function registerUnlinkedPurgeJob(boss: PgBoss): Promise<void> {
  await boss.createQueue(PGBOSS_QUEUE_EMAIL_UNLINKED_PURGE);
  await boss.work(PGBOSS_QUEUE_EMAIL_UNLINKED_PURGE, async () => {
    const result = await purgeStaleUnlinkedThreads(defaultDb, {
      now: new Date(),
      signal: AbortSignal.timeout(UNLINKED_THREAD_PURGE_TIMEOUT_MS),
    });
    console.warn("[email.unlinked-purge] done", result);
  });
  await boss.schedule(PGBOSS_QUEUE_EMAIL_UNLINKED_PURGE, UNLINKED_THREAD_PURGE_CRON);
}
