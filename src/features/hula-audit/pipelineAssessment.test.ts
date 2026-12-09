import { describe, expect, it } from "vitest";
import { flattenSubPipelines, parseBiginDefinitions } from "./biginDefinitions";
import { assessPipeline, type CrmStageInput, type DealCounts } from "./pipelineAssessment";
import { matchStage } from "./stageMatch";
import { syntheticDefinitions } from "./syntheticBigin";

const subs = flattenSubPipelines(syntheticDefinitions());
const standard = subs[0];
if (standard === undefined) throw new TypeError("synthetic definitions have no sub-pipeline");

const counts = (over: Partial<DealCounts> = {}): DealCounts => ({
  open: 0,
  won: 0,
  lost: 0,
  archived: 0,
  ...over,
});

const crmStage = (name: string, order: number, over: Partial<CrmStageInput> = {}) => ({
  name,
  order,
  closesAs: null,
  deals: counts(),
  ...over,
});

const pipeline = (name: string, stages: CrmStageInput[], subPipelineValues = {}) => ({
  name,
  recordType: "buyer",
  isArchived: false,
  stages,
  subPipelineValues,
});

describe("matchStage", () => {
  it("prefers the displayed Bigin name", () => {
    expect(matchStage("Quote Sent", standard).kind).toBe("display");
  });

  it("recognises the underlying Bigin value as an alias of the displayed stage", () => {
    const m = matchStage("Qualification", standard);
    expect(m.kind).toBe("alias");
    expect(m.stage?.display_value).toBe("Enquiry");
  });

  it("matches spacing and hyphen variants loosely", () => {
    expect(matchStage(" follow up a ", standard).kind).toBe("normalized");
  });

  it("reports names Bigin does not define as unknown", () => {
    expect(matchStage("Imported", standard)).toEqual({ kind: "unknown", stage: null });
  });
});

describe("assessPipeline", () => {
  it("chooses the sub-pipeline named by the deals' sub-pipeline field", () => {
    const a = assessPipeline(
      pipeline("Trade", [crmStage("Quote Sent", 0)], { Suppliers: 3 }),
      subs,
    );
    expect(a.chosen).toEqual({
      subPipeline: "Suppliers",
      teamPipeline: "Trade",
      basis: "sub_pipeline_field",
    });
  });

  it("refuses to choose when deals carry several sub-pipeline values", () => {
    const a = assessPipeline(
      pipeline("Trade", [crmStage("Quote Sent", 0)], { Suppliers: 1, "Trade Standard": 2 }),
      subs,
    );
    expect(a.chosen).toBeNull();
    expect(a.mixedSubPipelines).toBe(true);
  });

  it("does not match a pipeline whose deals carry no sub-pipeline value, even when stages agree", () => {
    const a = assessPipeline(
      pipeline("Trade Standard", [crmStage("Quote Sent", 0, { deals: counts({ open: 2 }) })]),
      subs,
    );
    expect(a.chosen).toBeNull();
    expect(a.candidates.find((c) => c.subPipeline === "Trade Standard")?.stagesMatched).toBe(1);
  });

  it("flags order, missing stages and renamed stages against the chosen sub-pipeline", () => {
    const a = assessPipeline(
      pipeline(
        "Vendor (import)",
        [
          crmStage("Sampling", 0, { deals: counts({ open: 2 }) }),
          crmStage("Qualification", 1, { deals: counts({ open: 3 }) }),
          crmStage("Closed Won", 2, { deals: counts({ won: 1, open: 1 }) }),
          crmStage("Imported", 3, { deals: counts({ open: 4 }) }),
        ],
        { "Trade Standard": 11 },
      ),
      subs,
    );
    expect(a.orderMatchesBigin).toBe(false);
    expect(a.missingBiginStages).toEqual(["Quote Sent", "Follow-up-A", "Closed Lost"]);
    expect(a.dealsInRenamedStages).toBe(3);
    expect(a.dealsInUnknownStages).toBe(4);
    expect(a.closesAsMismatches).toBe(1);
    expect(a.stages.find((s) => s.name === "Closed Won")?.openStatusInClosedStage).toBe(1);
  });

  it("leaves a pipeline unmatched when no stage is recognised", () => {
    const a = assessPipeline(pipeline("Other", [crmStage("Imported", 0)]), subs);
    expect(a.chosen).toBeNull();
    expect(a.orderMatchesBigin).toBeNull();
  });
});

describe("parseBiginDefinitions", () => {
  it("accepts the synthetic definitions", () => {
    expect(parseBiginDefinitions(JSON.stringify(syntheticDefinitions())).ok).toBe(true);
  });

  it("rejects definitions with an unknown forecast type", () => {
    const bad = syntheticDefinitions();
    const s = bad.pipelines[0]?.sub_pipelines[0]?.stages[0];
    if (s === undefined) throw new TypeError("fixture changed");
    Object.assign(s, { forecast_type: "Maybe" });
    const r = parseBiginDefinitions(JSON.stringify(bad));
    expect(r.ok ? null : r.error.id).toBe("E_HULAAUDIT_002");
  });
});
