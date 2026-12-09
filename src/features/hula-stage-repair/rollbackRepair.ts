import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { changeLogs, stages } from "@/db/schema";
import { err, ok, type Result } from "@/types/result";
import {
  type LogValue,
  logRow,
  REPAIR_SOURCE,
  ROLLBACK_SOURCE,
  stageHasDeals,
  type Tx,
} from "./stageRepairRepo";

export interface RollbackSummary {
  runId: string;
  rollbackRunId: string;
  restored: number;
  alreadyRestored: number;
  conflicts: string[];
}

type Outcome = { kind: "restored" } | { kind: "already" } | { kind: "conflict"; reason: string };

const RESTORED: Outcome = { kind: "restored" };
const ALREADY: Outcome = { kind: "already" };
const conflict = (reason: string): Outcome => ({ kind: "conflict", reason });

interface LoggedChange {
  stageId: string;
  field: string;
  from: unknown;
  to: unknown;
}

async function undoCreated(tx: Tx, c: LoggedChange, rollbackRun: string): Promise<Outcome> {
  const [stage] = await tx.select().from(stages).where(eq(stages.id, c.stageId)).for("update");
  if (stage === undefined) return ALREADY;
  if (await stageHasDeals(tx, c.stageId))
    return conflict(`stage "${stage.name}" now holds deals; kept`);
  await tx.delete(stages).where(eq(stages.id, c.stageId));
  await tx
    .insert(changeLogs)
    .values(logRow(c.stageId, "deleted", rollbackRun, ROLLBACK_SOURCE, stage, null));
  return RESTORED;
}

async function undoField(tx: Tx, c: LoggedChange, rollbackRun: string): Promise<Outcome> {
  const [stage] = await tx.select().from(stages).where(eq(stages.id, c.stageId)).for("update");
  if (stage === undefined) return conflict(`stage ${c.stageId} no longer exists`);
  const current = c.field === "order" ? stage.order : stage.closesAs;
  if (current === c.from) return ALREADY;
  if (current !== c.to)
    return conflict(`stage "${stage.name}" ${c.field} changed since the repair; kept`);
  const patch =
    c.field === "order"
      ? { order: c.from as number }
      : { closesAs: c.from as typeof stage.closesAs };
  await tx
    .update(stages)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(stages.id, c.stageId));
  await tx
    .insert(changeLogs)
    .values(logRow(c.stageId, c.field, rollbackRun, ROLLBACK_SOURCE, c.to, c.from));
  return RESTORED;
}

async function loggedChanges(tx: Tx, runId: string): Promise<LoggedChange[]> {
  const rows = await tx
    .select()
    .from(changeLogs)
    .where(
      and(
        eq(changeLogs.entityType, "stage"),
        sql`${changeLogs.newValue} ->> 'run' = ${runId}`,
        sql`${changeLogs.newValue} ->> 'source' = ${REPAIR_SOURCE}`,
      ),
    )
    .orderBy(desc(changeLogs.createdAt));
  return rows.map((r) => ({
    stageId: r.entityId,
    field: r.field,
    from: (r.oldValue as LogValue | null)?.value ?? null,
    to: (r.newValue as LogValue | null)?.value ?? null,
  }));
}

export async function rollbackRepair(
  db: Db,
  runId: string,
  signal: AbortSignal,
): Promise<Result<RollbackSummary, AppError>> {
  return db.transaction(async (tx) => {
    const changes = await loggedChanges(tx, runId);
    signal.throwIfAborted();
    if (changes.length === 0) {
      return err(
        new AppError(ERROR_IDS.HULA_REPAIR_RUN_NOT_FOUND, "no repair run with that id", { runId }),
      );
    }
    const summary: RollbackSummary = {
      runId,
      rollbackRunId: randomUUID(),
      restored: 0,
      alreadyRestored: 0,
      conflicts: [],
    };
    for (const c of changes) {
      const outcome =
        c.field === "created"
          ? await undoCreated(tx, c, summary.rollbackRunId)
          : await undoField(tx, c, summary.rollbackRunId);
      signal.throwIfAborted();
      if (outcome.kind === "restored") summary.restored += 1;
      else if (outcome.kind === "already") summary.alreadyRestored += 1;
      else summary.conflicts.push(outcome.reason);
    }
    return ok(summary);
  });
}
