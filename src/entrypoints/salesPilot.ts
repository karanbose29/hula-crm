import { parseArgs } from "node:util";
import type { AppError } from "@/constants/errorIds";
import { PILOT_SAMPLE_SIZE, PILOT_SCOPES, type PilotScope } from "@/constants/hulaPilot";
import { db, pool } from "@/db/client";
import { type EvidenceFile, readEvidence } from "@/features/hula-sales-pilot/evidence";
import { rollbackPilot } from "@/features/hula-sales-pilot/rollbackPilot";
import { runPilot } from "@/features/hula-sales-pilot/runPilot";
import type { Result } from "@/types/result";

const USAGE =
  "usage: --pipeline <CRM pipeline name> [--scope sample|pipeline] [--size 40] [--evidence <file.json> [--apply]]\n   or: --rollback <run id>";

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
      pipeline: { type: "string" },
      size: { type: "string" },
      scope: { type: "string", default: "sample" },
      evidence: { type: "string" },
      apply: { type: "boolean", default: false },
      rollback: { type: "string" },
    },
  });
  if (values.rollback !== undefined) {
    report(await rollbackPilot(db, values.rollback, signal), (v) =>
      v.conflicts.length === 0 ? "ROLLBACK COMPLETE" : "ROLLBACK DONE WITH CONFLICTS: see above",
    );
    return;
  }
  const size = Number(values.size ?? PILOT_SAMPLE_SIZE);
  const scope = PILOT_SCOPES.find((x): x is PilotScope => x === values.scope);
  if (
    values.pipeline === undefined ||
    scope === undefined ||
    !Number.isInteger(size) ||
    size < 1 ||
    size > 50
  ) {
    console.error(USAGE);
    process.exitCode = 2;
    return;
  }
  let evidence: EvidenceFile | null = null;
  if (values.evidence !== undefined) {
    const read = await readEvidence(values.evidence, signal);
    if (!read.ok) {
      report(read, () => "");
      return;
    }
    evidence = read.value;
  }
  const opts = { pipelineName: values.pipeline, size, scope, evidence, apply: values.apply };
  report(await runPilot(db, opts, signal), (v) => {
    if (v.applied) return `PILOT APPLIED. Rollback: --rollback ${v.runId ?? ""}`;
    if (evidence === null) return "LIST ONLY: nothing was written.";
    return "DRY RUN ONLY: nothing was written. Add --apply to write the fills.";
  });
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
