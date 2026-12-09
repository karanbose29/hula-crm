import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import type { CrmPipelineInput, CrmStageInput, DealCounts } from "./pipelineAssessment";
import type { CloseStatus } from "./stageMatch";

export type Exec = Pick<Db, "execute">;

export const SUB_PIPELINE_FIELD_NAME = "Sub-pipeline";

interface PipelineRow extends Record<string, unknown> {
  id: string;
  name: string;
  record_type: string;
  is_archived: boolean;
}

interface StageRow extends Record<string, unknown> {
  id: string;
  pipeline_id: string;
  name: string;
  order: number;
  closes_as: CloseStatus;
}

interface DealCountRow extends Record<string, unknown> {
  stage_id: string;
  status: "open" | "won" | "lost";
  archived: boolean;
  n: number;
}

interface SubPipelineRow extends Record<string, unknown> {
  pipeline_id: string;
  value: string;
  n: number;
}

const emptyCounts = (): DealCounts => ({ open: 0, won: 0, lost: 0, archived: 0 });

async function loadDealCounts(db: Exec, signal: AbortSignal): Promise<Map<string, DealCounts>> {
  const rows = await db.execute<DealCountRow>(sql`
    select stage_id, status::text as status, (archived_at is not null) as archived, count(*)::int as n
    from deals where deleted_at is null
    group by stage_id, status, (archived_at is not null)`);
  signal.throwIfAborted();
  const out = new Map<string, DealCounts>();
  for (const r of rows.rows) {
    const c = out.get(r.stage_id) ?? emptyCounts();
    c[r.status] += r.n;
    if (r.archived) c.archived += r.n;
    out.set(r.stage_id, c);
  }
  return out;
}

async function loadSubPipelineValues(
  db: Exec,
  signal: AbortSignal,
): Promise<Map<string, Record<string, number>>> {
  const rows = await db.execute<SubPipelineRow>(sql`
    select d.pipeline_id, btrim(d.custom_fields ->> f.key) as value, count(*)::int as n
    from deals d
    join custom_field_defs f on f.target_entity = 'deal' and f.name = ${SUB_PIPELINE_FIELD_NAME}
    where d.deleted_at is null and coalesce(btrim(d.custom_fields ->> f.key), '') <> ''
    group by d.pipeline_id, btrim(d.custom_fields ->> f.key)`);
  signal.throwIfAborted();
  const out = new Map<string, Record<string, number>>();
  for (const r of rows.rows) {
    const values = out.get(r.pipeline_id) ?? {};
    values[r.value] = r.n;
    out.set(r.pipeline_id, values);
  }
  return out;
}

export async function loadCrmPipelines(
  db: Exec,
  signal: AbortSignal,
): Promise<CrmPipelineInput[]> {
  const pipelines = await db.execute<PipelineRow>(sql`
    select id, name, record_type::text as record_type, is_archived from pipelines order by "order", name`);
  const stages = await db.execute<StageRow>(sql`
    select id, pipeline_id, name, "order", closes_as::text as closes_as from stages`);
  signal.throwIfAborted();
  const counts = await loadDealCounts(db, signal);
  const subValues = await loadSubPipelineValues(db, signal);
  return pipelines.rows.map((p) => ({
    name: p.name,
    recordType: p.record_type,
    isArchived: p.is_archived,
    subPipelineValues: subValues.get(p.id) ?? {},
    stages: stages.rows
      .filter((s) => s.pipeline_id === p.id)
      .map(
        (s): CrmStageInput => ({
          name: s.name,
          order: s.order,
          closesAs: s.closes_as,
          deals: counts.get(s.id) ?? emptyCounts(),
        }),
      ),
  }));
}
