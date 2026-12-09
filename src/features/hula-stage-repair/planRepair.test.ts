import { describe, expect, it } from "vitest";
import { flattenSubPipelines } from "@/features/hula-audit/biginDefinitions";
import { syntheticDefinitions } from "@/features/hula-audit/syntheticBigin";
import { type CurrentPipeline, type CurrentStage, planStageRepair } from "./planRepair";

const subs = flattenSubPipelines(syntheticDefinitions());

const stage = (
  id: string,
  name: string,
  order: number,
  closesAs: CurrentStage["closesAs"] = null,
) => ({
  id,
  name,
  order,
  closesAs,
});

const pipeline = (
  stages: CurrentStage[],
  subValues: Record<string, number> = { "Trade Standard": 5 },
) =>
  ({
    id: "p",
    name: "Trade",
    dealCount: 5,
    subPipelineValues: subValues,
    stages,
  }) satisfies CurrentPipeline;

describe("planStageRepair", () => {
  it("reorders existing stages, creates missing ones and sets won/lost to match Bigin", () => {
    const r = planStageRepair(
      pipeline([stage("a", "Sampling", 0), stage("b", "Enquiry", 1), stage("c", "Closed Won", 2)]),
      subs,
    );
    if (!r.ok) throw new TypeError(r.unresolved.join("; "));
    expect(r.plan.subPipeline).toBe("Trade Standard");
    expect(r.plan.ops).toEqual([
      { kind: "reorder", stageId: "b", name: "Enquiry", from: 1, to: 0 },
      { kind: "create", name: "Quote Sent", order: 1, closesAs: null },
      { kind: "create", name: "Follow-up-A", order: 2, closesAs: null },
      { kind: "reorder", stageId: "a", name: "Sampling", from: 0, to: 3 },
      { kind: "reorder", stageId: "c", name: "Closed Won", from: 2, to: 4 },
      { kind: "set_closes_as", stageId: "c", name: "Closed Won", from: null, to: "won" },
      { kind: "create", name: "Closed Lost", order: 5, closesAs: "lost" },
    ]);
  });

  it("plans nothing for a pipeline that already matches Bigin", () => {
    const names = ["Enquiry", "Quote Sent", "Follow-up-A", "Sampling"];
    const done = [
      ...names.map((n, i) => stage(n, n, i)),
      stage("w", "Closed Won", 4, "won"),
      stage("l", "Closed Lost", 5, "lost"),
    ];
    const r = planStageRepair(pipeline(done), subs);
    expect(r.ok && r.plan.ops).toEqual([]);
  });

  it("leaves a closed stage that Bigin counts as won but is not named Closed Won unset, for review", () => {
    const r = planStageRepair(pipeline([stage("x", "Closed Parked", 0)], { Suppliers: 5 }), subs);
    if (!r.ok) throw new TypeError(r.unresolved.join("; "));
    expect(r.plan.ops).toContainEqual({
      kind: "create",
      name: "Closed Won",
      order: 2,
      closesAs: "won",
    });
    expect(r.plan.ops.some((o) => o.kind === "set_closes_as")).toBe(false);
    expect(r.plan.review).toEqual([
      'Bigin counts "Closed Parked" as won; its won/lost setting is left unset for review',
    ]);
  });

  it("refuses a pipeline with a stage name Bigin does not define", () => {
    const r = planStageRepair(pipeline([stage("a", "Qualification", 0)]), subs);
    expect(r).toEqual({
      ok: false,
      unresolved: ['CRM stage "Qualification" is not a Bigin stage name'],
    });
  });

  it("refuses a pipeline whose deals do not all carry one sub-pipeline value", () => {
    expect(planStageRepair(pipeline([], {}), subs).ok).toBe(false);
    expect(planStageRepair(pipeline([], { "Trade Standard": 4 }), subs).ok).toBe(false);
    expect(planStageRepair(pipeline([], { "Trade Standard": 3, Suppliers: 2 }), subs).ok).toBe(
      false,
    );
  });
});
