import { type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { type BiginDefinitions, flattenSubPipelines } from "./biginDefinitions";
import { assessPipeline, type PipelineAssessment } from "./pipelineAssessment";
import { type Exec, loadCrmPipelines } from "./pipelineData";
import { EMAIL_RANGE, QUALITY_CHECKS } from "./qualityChecks";

export const AUDIT_STATEMENT_TIMEOUT_MS = 120_000;

export interface AuditReport {
  generatedAt: string;
  biginObservedAt: string;
  biginSubPipelines: { teamPipeline: string; subPipeline: string; stages: number }[];
  pipelines: PipelineAssessment[];
  quality: Record<string, Record<string, number>>;
  emailRange: { first: string | null; last: string | null };
}

export async function inReadOnlyTransaction<T>(
  db: Db,
  signal: AbortSignal,
  work: (tx: Exec) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`set transaction read only`);
    await tx.execute(sql.raw(`set local statement_timeout = ${AUDIT_STATEMENT_TIMEOUT_MS}`));
    signal.throwIfAborted();
    return work(tx);
  });
}

async function countOf(tx: Exec, query: SQL): Promise<number> {
  const r = await tx.execute<{ n: string }>(sql`select (${query})::text as n`);
  return Number(r.rows[0]?.n ?? 0);
}

async function runQualityChecks(
  tx: Exec,
  signal: AbortSignal,
): Promise<Record<string, Record<string, number>>> {
  const out: Record<string, Record<string, number>> = {};
  for (const [section, checks] of Object.entries(QUALITY_CHECKS)) {
    const values: Record<string, number> = {};
    for (const [name, query] of Object.entries(checks)) {
      values[name] = await countOf(tx, query);
      signal.throwIfAborted();
    }
    out[section] = values;
  }
  return out;
}

export async function runAudit(
  db: Db,
  defs: BiginDefinitions,
  signal: AbortSignal,
): Promise<AuditReport> {
  const subs = flattenSubPipelines(defs);
  return inReadOnlyTransaction(db, signal, async (tx) => {
    const crm = await loadCrmPipelines(tx, signal);
    const quality = await runQualityChecks(tx, signal);
    const range = await tx.execute<{ first: string | null; last: string | null }>(EMAIL_RANGE);
    signal.throwIfAborted();
    return {
      generatedAt: new Date().toISOString(),
      biginObservedAt: defs.observed_at,
      biginSubPipelines: subs.map((s) => ({
        teamPipeline: s.teamPipeline,
        subPipeline: s.name,
        stages: s.stages.length,
      })),
      pipelines: crm.map((p) => assessPipeline(p, subs)),
      quality,
      emailRange: { first: range.rows[0]?.first ?? null, last: range.rows[0]?.last ?? null },
    };
  });
}
