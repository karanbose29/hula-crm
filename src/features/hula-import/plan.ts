import { planActivities, planNotes } from "./planActivity";
import { planOrganizations, planPersons } from "./planContacts";
import { planDeals, planStageHistory } from "./planDeals";
import { PlanState } from "./planShared";
import type { ImportPlan, PlanContext, PlanReport, SideType } from "./planTypes";
import type { CanonicalData } from "./readCanonical";

const SIDES: readonly SideType[] = ["buyer", "vendor", "other", "unclassified"];

function sidesOf(rows: CanonicalData["recordTypes"], report: PlanReport): Map<string, SideType> {
  const sides = new Map<string, SideType>();
  for (const r of rows) {
    const side = SIDES.find((s) => s === r.record_type);
    if (side === undefined) {
      report.issues.push(`record type "${r.record_type ?? ""}" is not one of ${SIDES.join(", ")}`);
      continue;
    }
    sides.set(`${r.entity ?? ""}:${r.canonical_id ?? ""}`, side);
  }
  return sides;
}

export function buildPlan(
  data: CanonicalData,
  ctx: PlanContext,
): { plan: ImportPlan; report: PlanReport } {
  const report: PlanReport = { issues: [], unmappedOwners: {}, skipped: {} };
  const state = new PlanState(ctx, report, sidesOf(data.recordTypes, report));
  const organizations = planOrganizations(state, data.organizations);
  const persons = planPersons(state, data.people);
  const { deals, pipelines } = planDeals(state, data.deals);
  const plan: ImportPlan = {
    organizations,
    persons,
    deals,
    pipelines,
    notes: planNotes(state, data.notes),
    activities: planActivities(state, data.activities),
    stageHistory: planStageHistory(state, data.stageHistory),
    customFieldNames: {
      organization: [...state.customNames.organization],
      person: [...state.customNames.person],
      deal: [...state.customNames.deal],
    },
  };
  return { plan, report };
}
