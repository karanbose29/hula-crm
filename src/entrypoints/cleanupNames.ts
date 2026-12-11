import { db, pool } from "@/db/client";
import { changesCsv } from "@/features/cleanup/changesCsv";
import { firstAdminActor } from "@/features/cleanup/cleanupActor";
import { runCleanup } from "@/features/cleanup/runCleanup";

const ONE_HOUR_MS = 3_600_000;

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const signal = AbortSignal.timeout(ONE_HOUR_MS);
  const actor = await firstAdminActor(db, signal);
  if (actor === null) {
    console.error("no active admin user to record the clean-up against");
    process.exitCode = 1;
    await pool.end();
    return;
  }
  const apply = args.has("--apply");
  const { summary, changes } = await runCleanup(
    db,
    actor,
    { apply, mergeReview: args.has("--merge-review") },
    signal,
  );
  if (args.has("--report")) process.stdout.write(changesCsv(changes));
  const counts = Object.entries(summary)
    .map(([k, v]) => `${k}=${String(v)}`)
    .join(" ");
  console.warn(`${apply ? "applied" : "dry run"}: ${counts}`);
  await pool.end();
}

void main();
