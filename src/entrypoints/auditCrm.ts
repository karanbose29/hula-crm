import { parseArgs } from "node:util";
import { db, pool } from "@/db/client";
import { readBiginDefinitions } from "@/features/hula-audit/biginDefinitions";
import { runAudit } from "@/features/hula-audit/runAudit";

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { bigin: { type: "string" } } });
  if (values.bigin === undefined) {
    console.error("usage: --bigin <bigin_pipeline_definitions.json>");
    process.exitCode = 2;
    return;
  }
  const signal = AbortSignal.timeout(15 * 60_000);
  const defs = await readBiginDefinitions(values.bigin, signal);
  if (!defs.ok) {
    console.error(`${defs.error.id}: ${defs.error.message}`);
    console.error(JSON.stringify(defs.error.context ?? {}, null, 2));
    process.exitCode = 1;
    await pool.end();
    return;
  }
  const report = await runAudit(db, defs.value, signal);
  await pool.end();
  console.warn(JSON.stringify(report, null, 2));
  console.warn("READ-ONLY AUDIT: nothing was written.");
}

void main();
