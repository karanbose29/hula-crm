import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { PilotScope } from "@/constants/hulaPilot";
import type { Db } from "@/db/client";
import type { Tx } from "@/features/hula-stage-repair/stageRepairRepo";
import { err, ok, type Result } from "@/types/result";
import { loadCompanies, type PipelineCompany, pipelineOrgIds } from "./companies";
import type { EvidenceFile } from "./evidence";
import { findPipelineIds, loadSnapshots, pilotActorId, writeFill } from "./pilotRepo";
import { type EnrichmentPlan, planEnrichment, type Skip } from "./planEnrichment";
import { loadSample, type SampleDeal } from "./sample";

export interface PilotOptions {
  pipelineName: string;
  size: number;
  scope: PilotScope;
  evidence: EvidenceFile | null;
  apply: boolean;
}

export interface PilotSummary {
  applied: boolean;
  runId: string | null;
  sample: SampleDeal[];
  companies: PipelineCompany[];
  counts: {
    sampleDeals: number;
    sampleCompanies: number;
    companiesWithGaps: number;
    fills: number;
    skipped: number;
  };
  fills: { orgId: string; field: string; value: string; basis: string; confidence: string }[];
  skipped: Skip[];
}

interface Planned {
  sample: SampleDeal[];
  companies: PipelineCompany[];
  plan: EnrichmentPlan;
}

async function planIn(
  tx: Tx,
  opts: PilotOptions,
  lock: boolean,
  signal: AbortSignal,
): Promise<Result<Planned, AppError>> {
  const ids = await findPipelineIds(tx, opts.pipelineName, signal);
  const [pipelineId] = ids;
  if (ids.length !== 1 || pipelineId === undefined) {
    return err(
      new AppError(
        ERROR_IDS.HULA_REPAIR_PIPELINE_AMBIGUOUS,
        "pipeline name must match one pipeline",
        {
          pipelineName: opts.pipelineName,
          matches: ids.length,
        },
      ),
    );
  }
  const whole = opts.scope === "pipeline";
  const sample = whole ? [] : await loadSample(tx, pipelineId, opts.size, signal);
  const companies = whole ? await loadCompanies(tx, pipelineId, signal) : [];
  const items = opts.evidence?.items ?? [];
  const inScope = whole
    ? await pipelineOrgIds(tx, pipelineId, signal)
    : new Set(sample.flatMap((d) => (d.orgId === null ? [] : [d.orgId])));
  const orgs = await loadSnapshots(
    tx,
    [...new Set(items.map((i) => i.orgId))],
    inScope,
    lock,
    signal,
  );
  return ok({ sample, companies, plan: planEnrichment(orgs, items) });
}

function summarise(p: Planned, applied: boolean, runId: string | null): PilotSummary {
  const { sample, companies, plan } = p;
  return {
    applied,
    runId,
    sample,
    companies,
    counts: {
      sampleDeals: sample.length,
      sampleCompanies: new Set(sample.flatMap((d) => (d.orgId === null ? [] : [d.orgId]))).size,
      companiesWithGaps: companies.length,
      fills: plan.fills.length,
      skipped: plan.skipped.length,
    },
    fills: plan.fills.map((f) => ({
      orgId: f.orgId,
      field: f.field,
      value: f.value,
      basis: f.evidence.basis,
      confidence: f.evidence.confidence,
    })),
    skipped: plan.skipped,
  };
}

export async function runPilot(
  db: Db,
  opts: PilotOptions,
  signal: AbortSignal,
): Promise<Result<PilotSummary, AppError>> {
  return db.transaction(async (tx) => {
    const writing = opts.apply && opts.evidence !== null;
    if (!writing) await tx.execute(sql`set transaction read only`);
    const planned = await planIn(tx, opts, writing, signal);
    if (!planned.ok) return planned;
    const { plan } = planned.value;
    if (!writing || plan.fills.length === 0 || opts.evidence === null)
      return ok(summarise(planned.value, false, null));
    const runId = randomUUID();
    const actorId = await pilotActorId(tx, signal);
    for (const fill of plan.fills) {
      await writeFill(tx, fill, { run: runId, checkedOn: opts.evidence.checkedOn, actorId });
      signal.throwIfAborted();
    }
    const again = await planIn(tx, opts, true, signal);
    if (!again.ok || again.value.plan.fills.length > 0) {
      throw new AppError(ERROR_IDS.HULA_PILOT_NOT_IDEMPOTENT, "pilot left changes behind", {
        pipelineName: opts.pipelineName,
      });
    }
    return ok(summarise(planned.value, true, runId));
  });
}
