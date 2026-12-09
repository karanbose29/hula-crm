import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { changeLogs, deals, pipelines, stages } from "@/db/schema";
import { SUB_PIPELINE_FIELD_NAME } from "@/features/hula-audit/pipelineData";
import type { CurrentPipeline, StageOp } from "./planRepair";

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export const REPAIR_SOURCE = "bigin_stage_repair";
export const ROLLBACK_SOURCE = "bigin_stage_repair_rollback";

export interface LogValue {
  run: string;
  source: string;
  value: unknown;
}

export async function findPipelineIds(
  tx: Tx,
  name: string,
  signal: AbortSignal,
): Promise<string[]> {
  const rows = await tx
    .select({ id: pipelines.id })
    .from(pipelines)
    .where(eq(pipelines.name, name));
  signal.throwIfAborted();
  return rows.map((r) => r.id);
}

export async function loadCurrentPipeline(
  tx: Tx,
  pipelineId: string,
  lock: boolean,
  signal: AbortSignal,
): Promise<CurrentPipeline> {
  const [p] = await tx.select().from(pipelines).where(eq(pipelines.id, pipelineId));
  const stageQuery = tx
    .select({ id: stages.id, name: stages.name, order: stages.order, closesAs: stages.closesAs })
    .from(stages)
    .where(eq(stages.pipelineId, pipelineId));
  const stageRows = lock ? await stageQuery.for("update") : await stageQuery;
  const dealCount = await tx.execute<{ n: number }>(
    sql`select count(*)::int as n from deals where pipeline_id = ${pipelineId} and deleted_at is null`,
  );
  const values = await tx.execute<{ value: string; n: number }>(sql`
    select btrim(d.custom_fields ->> f.key) as value, count(*)::int as n
    from deals d
    join custom_field_defs f on f.target_entity = 'deal' and f.name = ${SUB_PIPELINE_FIELD_NAME}
    where d.pipeline_id = ${pipelineId} and d.deleted_at is null
      and coalesce(btrim(d.custom_fields ->> f.key), '') <> ''
    group by 1`);
  signal.throwIfAborted();
  return {
    id: pipelineId,
    name: p?.name ?? "",
    dealCount: dealCount.rows[0]?.n ?? 0,
    subPipelineValues: Object.fromEntries(values.rows.map((r) => [r.value, r.n])),
    stages: stageRows,
  };
}

export function logRow(
  stageId: string,
  field: string,
  run: string,
  source: string,
  from: unknown,
  to: unknown,
) {
  return {
    entityType: "stage",
    entityId: stageId,
    field,
    oldValue: { run, source, value: from } satisfies LogValue,
    newValue: { run, source, value: to } satisfies LogValue,
  };
}

async function applyOne(tx: Tx, pipelineId: string, op: StageOp, run: string): Promise<void> {
  if (op.kind === "create") {
    const [row] = await tx
      .insert(stages)
      .values({ pipelineId, name: op.name, order: op.order, closesAs: op.closesAs })
      .returning({ id: stages.id });
    if (row === undefined) return;
    await tx.insert(changeLogs).values(logRow(row.id, "created", run, REPAIR_SOURCE, null, op));
    return;
  }
  const patch = op.kind === "reorder" ? { order: op.to } : { closesAs: op.to };
  await tx
    .update(stages)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(stages.id, op.stageId), eq(stages.pipelineId, pipelineId)));
  const field = op.kind === "reorder" ? "order" : "closes_as";
  await tx.insert(changeLogs).values(logRow(op.stageId, field, run, REPAIR_SOURCE, op.from, op.to));
}

export async function applyOps(
  tx: Tx,
  pipelineId: string,
  ops: readonly StageOp[],
  run: string,
  signal: AbortSignal,
): Promise<void> {
  for (const op of ops) {
    await applyOne(tx, pipelineId, op, run);
    signal.throwIfAborted();
  }
}

export async function stageHasDeals(tx: Tx, stageId: string): Promise<boolean> {
  const rows = await tx
    .select({ id: deals.id })
    .from(deals)
    .where(eq(deals.stageId, stageId))
    .limit(1);
  return rows.length > 0;
}
