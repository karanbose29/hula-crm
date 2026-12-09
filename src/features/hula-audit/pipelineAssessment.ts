import type { DealStatus } from "@/constants/dealStatus";
import type { BiginSubPipeline } from "./biginDefinitions";
import {
  type CloseStatus,
  closesAsOf,
  isStrictlyIncreasing,
  matchStage,
  normalizeStageName,
  type StageMatchKind,
} from "./stageMatch";

export type DealCounts = Record<DealStatus, number> & { archived: number };

export interface CrmStageInput {
  name: string;
  order: number;
  closesAs: CloseStatus;
  deals: DealCounts;
}

export interface CrmPipelineInput {
  name: string;
  recordType: string;
  isArchived: boolean;
  stages: CrmStageInput[];
  subPipelineValues: Record<string, number>;
}

export type ChoiceBasis = "sub_pipeline_field" | "name" | "stages";

export interface Candidate {
  subPipeline: string;
  teamPipeline: string;
  nameMatch: boolean;
  stagesMatched: number;
  dealsMatched: number;
}

export interface StageAssessment {
  name: string;
  order: number;
  deals: number;
  matchKind: StageMatchKind;
  biginName: string | null;
  biginSequence: number | null;
  closesAs: CloseStatus;
  biginClosesAs: CloseStatus;
  closedStatusInOpenStage: number;
  openStatusInClosedStage: number;
}

export interface PipelineAssessment {
  name: string;
  recordType: string;
  isArchived: boolean;
  deals: number;
  stageCount: number;
  subPipelineValues: Record<string, number>;
  mixedSubPipelines: boolean;
  candidates: Candidate[];
  chosen: { subPipeline: string; teamPipeline: string; basis: ChoiceBasis } | null;
  stages: StageAssessment[];
  missingBiginStages: string[];
  orderMatchesBigin: boolean | null;
  closesAsMismatches: number;
  dealsInUnknownStages: number;
  dealsInRenamedStages: number;
}

const total = (d: DealCounts): number => d.open + d.won + d.lost;

function candidateFor(p: CrmPipelineInput, sub: BiginSubPipeline): Candidate {
  const key = normalizeStageName(p.name);
  const matched = p.stages.filter((s) => matchStage(s.name, sub).kind !== "unknown");
  return {
    subPipeline: sub.name,
    teamPipeline: sub.teamPipeline,
    nameMatch: key === normalizeStageName(sub.name) || key === normalizeStageName(sub.teamPipeline),
    stagesMatched: matched.length,
    dealsMatched: matched.reduce((n, s) => n + total(s.deals), 0),
  };
}

function byStageEvidence(pool: Candidate[]): Candidate | null {
  const ranked = [...pool].sort(
    (a, b) => b.dealsMatched - a.dealsMatched || b.stagesMatched - a.stagesMatched,
  );
  const [first, second] = ranked;
  if (first === undefined || first.stagesMatched === 0) return null;
  const tied =
    second !== undefined &&
    second.dealsMatched === first.dealsMatched &&
    second.stagesMatched === first.stagesMatched;
  return tied ? null : first;
}

function choose(
  p: CrmPipelineInput,
  candidates: Candidate[],
): { candidate: Candidate; basis: ChoiceBasis } | null {
  const fieldValues = Object.keys(p.subPipelineValues);
  if (fieldValues.length === 1) {
    const hit = candidates.find((c) => c.subPipeline === fieldValues[0]);
    if (hit !== undefined) return { candidate: hit, basis: "sub_pipeline_field" };
  }
  if (fieldValues.length > 1) return null;
  const exactSub = candidates.filter(
    (c) => normalizeStageName(c.subPipeline) === normalizeStageName(p.name),
  );
  if (exactSub.length === 1 && exactSub[0] !== undefined)
    return { candidate: exactSub[0], basis: "name" };
  const named = candidates.filter((c) => c.nameMatch);
  const best = byStageEvidence(named.length > 0 ? named : candidates);
  return best === null ? null : { candidate: best, basis: "stages" };
}

function assessStage(s: CrmStageInput, sub: BiginSubPipeline | null): StageAssessment {
  const m = sub === null ? { kind: "unknown" as const, stage: null } : matchStage(s.name, sub);
  const biginClosesAs = m.stage === null ? null : closesAsOf(m.stage);
  const known = m.stage !== null;
  return {
    name: s.name,
    order: s.order,
    deals: total(s.deals),
    matchKind: m.kind,
    biginName: m.stage?.display_value ?? null,
    biginSequence: m.stage?.sequence ?? null,
    closesAs: s.closesAs,
    biginClosesAs,
    closedStatusInOpenStage: known && biginClosesAs === null ? s.deals.won + s.deals.lost : 0,
    openStatusInClosedStage: known && biginClosesAs !== null ? s.deals.open : 0,
  };
}

export function assessPipeline(
  p: CrmPipelineInput,
  subs: readonly BiginSubPipeline[],
): PipelineAssessment {
  const candidates = subs.map((sub) => candidateFor(p, sub));
  const picked = choose(p, candidates);
  const sub =
    picked === null
      ? null
      : (subs.find(
          (x) =>
            x.name === picked.candidate.subPipeline &&
            x.teamPipeline === picked.candidate.teamPipeline,
        ) ?? null);
  const stages = [...p.stages].sort((a, b) => a.order - b.order).map((s) => assessStage(s, sub));
  const seen = new Set(stages.map((s) => s.biginName).filter((n) => n !== null));
  const sequences = stages.flatMap((s) => (s.biginSequence === null ? [] : [s.biginSequence]));
  return {
    name: p.name,
    recordType: p.recordType,
    isArchived: p.isArchived,
    deals: stages.reduce((n, s) => n + s.deals, 0),
    stageCount: stages.length,
    subPipelineValues: p.subPipelineValues,
    mixedSubPipelines: Object.keys(p.subPipelineValues).length > 1,
    candidates,
    chosen:
      picked === null
        ? null
        : {
            subPipeline: picked.candidate.subPipeline,
            teamPipeline: picked.candidate.teamPipeline,
            basis: picked.basis,
          },
    stages,
    missingBiginStages:
      sub === null
        ? []
        : sub.stages.filter((b) => !seen.has(b.display_value)).map((b) => b.display_value),
    orderMatchesBigin: sub === null ? null : isStrictlyIncreasing(sequences),
    closesAsMismatches: stages.filter(
      (s) => s.matchKind !== "unknown" && s.closesAs !== s.biginClosesAs,
    ).length,
    dealsInUnknownStages: stages
      .filter((s) => s.matchKind === "unknown")
      .reduce((n, s) => n + s.deals, 0),
    dealsInRenamedStages: stages
      .filter((s) => s.matchKind === "alias" || s.matchKind === "normalized")
      .reduce((n, s) => n + s.deals, 0),
  };
}
