import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { type BiginDefinitions, flattenSubPipelines } from "@/features/hula-audit/biginDefinitions";
import { err, ok, type Result } from "@/types/result";
import { planStageRepair, type RepairPlan } from "./planRepair";
import { applyOps, findPipelineIds, loadCurrentPipeline, type Tx } from "./stageRepairRepo";

export interface RepairOptions {
  pipelineName: string;
  apply: boolean;
}

export interface RepairSummary {
  applied: boolean;
  runId: string | null;
  plan: RepairPlan;
  counts: Record<"reorder" | "set_closes_as" | "create", number>;
  stagesAfter: { name: string; order: number; closesAs: string | null }[];
}

function countOps(plan: RepairPlan): RepairSummary["counts"] {
  const counts = { reorder: 0, set_closes_as: 0, create: 0 };
  for (const op of plan.ops) counts[op.kind] += 1;
  return counts;
}

async function planFor(
  tx: Tx,
  defs: BiginDefinitions,
  pipelineName: string,
  lock: boolean,
  signal: AbortSignal,
): Promise<Result<RepairPlan, AppError>> {
  const ids = await findPipelineIds(tx, pipelineName, signal);
  const [id] = ids;
  if (ids.length !== 1 || id === undefined) {
    return err(
      new AppError(
        ERROR_IDS.HULA_REPAIR_PIPELINE_AMBIGUOUS,
        "pipeline name must match one pipeline",
        {
          pipelineName,
          matches: ids.length,
        },
      ),
    );
  }
  const current = await loadCurrentPipeline(tx, id, lock, signal);
  const outcome = planStageRepair(current, flattenSubPipelines(defs));
  if (!outcome.ok) {
    return err(
      new AppError(
        ERROR_IDS.HULA_REPAIR_UNRESOLVED,
        "pipeline left unchanged: mapping unresolved",
        {
          pipelineName,
          unresolved: outcome.unresolved,
        },
      ),
    );
  }
  return ok(outcome.plan);
}

async function stagesAfter(tx: Tx, pipelineId: string): Promise<RepairSummary["stagesAfter"]> {
  const rows = await tx.execute<{ name: string; order: number; closes_as: string | null }>(
    sql`select name, "order", closes_as::text as closes_as from stages where pipeline_id = ${pipelineId} order by "order", name`,
  );
  return rows.rows.map((r) => ({ name: r.name, order: r.order, closesAs: r.closes_as }));
}

export async function repairStages(
  db: Db,
  defs: BiginDefinitions,
  opts: RepairOptions,
  signal: AbortSignal,
): Promise<Result<RepairSummary, AppError>> {
  return db.transaction(async (tx) => {
    if (!opts.apply) await tx.execute(sql`set transaction read only`);
    const planned = await planFor(tx, defs, opts.pipelineName, opts.apply, signal);
    if (!planned.ok) return planned;
    const plan = planned.value;
    if (!opts.apply || plan.ops.length === 0) {
      return ok({
        applied: false,
        runId: null,
        plan,
        counts: countOps(plan),
        stagesAfter: await stagesAfter(tx, plan.pipelineId),
      });
    }
    const runId = randomUUID();
    await applyOps(tx, plan.pipelineId, plan.ops, runId, signal);
    const again = await planFor(tx, defs, opts.pipelineName, true, signal);
    if (!again.ok || again.value.ops.length > 0) {
      throw new AppError(ERROR_IDS.HULA_REPAIR_NOT_IDEMPOTENT, "repair left changes behind", {
        pipelineName: opts.pipelineName,
      });
    }
    return ok({
      applied: true,
      runId,
      plan,
      counts: countOps(plan),
      stagesAfter: await stagesAfter(tx, plan.pipelineId),
    });
  });
}
