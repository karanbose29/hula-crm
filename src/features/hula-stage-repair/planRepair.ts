import type { BiginStage, BiginSubPipeline } from "@/features/hula-audit/biginDefinitions";
import { type CloseStatus, closesAsOf } from "@/features/hula-audit/stageMatch";

export interface CurrentStage {
  id: string;
  name: string;
  order: number;
  closesAs: CloseStatus;
}

export interface CurrentPipeline {
  id: string;
  name: string;
  dealCount: number;
  subPipelineValues: Record<string, number>;
  stages: CurrentStage[];
}

export type StageOp =
  | { kind: "reorder"; stageId: string; name: string; from: number; to: number }
  | { kind: "set_closes_as"; stageId: string; name: string; from: CloseStatus; to: CloseStatus }
  | { kind: "create"; name: string; order: number; closesAs: CloseStatus };

export interface RepairPlan {
  pipelineId: string;
  pipelineName: string;
  subPipeline: string;
  teamPipeline: string;
  ops: StageOp[];
  review: string[];
}

export type PlanOutcome = { ok: true; plan: RepairPlan } | { ok: false; unresolved: string[] };

const CLOSED_NAME: Record<"won" | "lost", string> = { won: "Closed Won", lost: "Closed Lost" };

function intendedClosesAs(stage: BiginStage, review: string[]): CloseStatus {
  const bigin = closesAsOf(stage);
  if (bigin === null || stage.display_value === CLOSED_NAME[bigin]) return bigin;
  review.push(
    `Bigin counts "${stage.display_value}" as ${bigin}; its won/lost setting is left unset for review`,
  );
  return null;
}

function resolveSubPipeline(
  p: CurrentPipeline,
  subs: readonly BiginSubPipeline[],
): BiginSubPipeline | string[] {
  const values = Object.entries(p.subPipelineValues);
  if (values.length !== 1) return ["deals do not carry exactly one Bigin sub-pipeline value"];
  const [value, count] = values[0] ?? ["", 0];
  if (count !== p.dealCount) return [`${p.dealCount - count} deals carry no sub-pipeline value`];
  const matches = subs.filter((s) => s.name === value);
  if (matches.length !== 1 || matches[0] === undefined)
    return [`sub-pipeline "${value}" is not exactly one Bigin sub-pipeline`];
  return matches[0];
}

function unresolvedStages(p: CurrentPipeline, sub: BiginSubPipeline): string[] {
  const names = new Set(sub.stages.map((s) => s.display_value));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of p.stages) {
    if (!names.has(s.name)) out.push(`CRM stage "${s.name}" is not a Bigin stage name`);
    if (seen.has(s.name)) out.push(`CRM stage "${s.name}" appears twice`);
    seen.add(s.name);
  }
  return out;
}

function opsFor(p: CurrentPipeline, sub: BiginSubPipeline, review: string[]): StageOp[] {
  const byName = new Map(p.stages.map((s) => [s.name, s]));
  return sub.stages.flatMap((b, to): StageOp[] => {
    const closesAs = intendedClosesAs(b, review);
    const current = byName.get(b.display_value);
    if (current === undefined)
      return [{ kind: "create", name: b.display_value, order: to, closesAs }];
    const ops: StageOp[] = [];
    if (current.order !== to)
      ops.push({
        kind: "reorder",
        stageId: current.id,
        name: current.name,
        from: current.order,
        to,
      });
    if (current.closesAs !== closesAs)
      ops.push({
        kind: "set_closes_as",
        stageId: current.id,
        name: current.name,
        from: current.closesAs,
        to: closesAs,
      });
    return ops;
  });
}

export function planStageRepair(
  p: CurrentPipeline,
  subs: readonly BiginSubPipeline[],
): PlanOutcome {
  const sub = resolveSubPipeline(p, subs);
  if (Array.isArray(sub)) return { ok: false, unresolved: sub };
  const unresolved = unresolvedStages(p, sub);
  if (unresolved.length > 0) return { ok: false, unresolved };
  const review: string[] = [];
  return {
    ok: true,
    plan: {
      pipelineId: p.id,
      pipelineName: p.name,
      subPipeline: sub.name,
      teamPipeline: sub.teamPipeline,
      ops: opsFor(p, sub, review),
      review,
    },
  };
}
