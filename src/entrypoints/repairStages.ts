import { parseArgs } from "node:util";
import type { AppError } from "@/constants/errorIds";
import { db, pool } from "@/db/client";
import { readBiginDefinitions } from "@/features/hula-audit/biginDefinitions";
import { repairStages } from "@/features/hula-stage-repair/repairStages";
import { rollbackRepair } from "@/features/hula-stage-repair/rollbackRepair";
import type { Result } from "@/types/result";

const USAGE =
  "usage: --bigin <definitions.json> --pipeline <CRM pipeline name> [--apply]\n   or: --rollback <run id>";

function report<T>(result: Result<T, AppError>, doneLine: (value: T) => string): void {
  if (!result.ok) {
    console.error(`${result.error.id}: ${result.error.message}`);
    console.error(JSON.stringify(result.error.context ?? {}, null, 2));
    process.exitCode = 1;
    return;
  }
  console.warn(JSON.stringify(result.value, null, 2));
  console.warn(doneLine(result.value));
}

async function run(signal: AbortSignal): Promise<void> {
  const { values } = parseArgs({
    options: {
      bigin: { type: "string" },
      pipeline: { type: "string" },
      apply: { type: "boolean", default: false },
      rollback: { type: "string" },
    },
  });
  if (values.rollback !== undefined) {
    report(await rollbackRepair(db, values.rollback, signal), (v) =>
      v.conflicts.length === 0 ? "ROLLBACK COMPLETE" : "ROLLBACK DONE WITH CONFLICTS: see above",
    );
    return;
  }
  if (values.bigin === undefined || values.pipeline === undefined) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  const defs = await readBiginDefinitions(values.bigin, signal);
  if (!defs.ok) {
    report(defs, () => "");
    return;
  }
  const opts = { pipelineName: values.pipeline, apply: values.apply };
  report(await repairStages(db, defs.value, opts, signal), (v) =>
    v.applied
      ? `REPAIR APPLIED. Rollback: --rollback ${v.runId ?? ""}`
      : "DRY RUN ONLY: nothing was written. Add --apply to repair.",
  );
}

async function main(): Promise<void> {
  try {
    await run(AbortSignal.timeout(15 * 60_000));
  } catch (cause) {
    console.error(cause instanceof Error ? cause.message : String(cause));
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void main();
