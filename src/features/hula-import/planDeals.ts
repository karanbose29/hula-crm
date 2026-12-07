import { jsonRecord, parseDateOnly, parseTimestamp, splitList, textOrNull } from "./parseValues";
import type { PlanState } from "./planShared";
import {
  type CustomValues,
  type PlannedDeal,
  type PlannedPipeline,
  type PlannedStageChange,
  UNNAMED,
  VENDOR_IMPORT_PIPELINE,
} from "./planTypes";
import type { Row } from "./readCanonical";

const AMOUNT = /^-?\d+(\.\d+)?$/;
const LEGACY_KEYS = ["amount", "currency", "fx_rate_to_usd", "fx_rate_date", "fx_source"];

function statusOf(r: Row): { status: PlannedDeal["status"]; recoveredWon: boolean } {
  const raw = (r.status ?? "").toLowerCase();
  const status = raw === "won" || raw === "lost" ? raw : "open";
  if (status === "open" && (r.pd_status ?? "").toLowerCase() === "won")
    return { status: "won", recoveredWon: true };
  return { status, recoveredWon: false };
}

function legacyOf(r: Row, vendor: boolean): PlannedDeal["legacyCurrencyValue"] {
  const parsed = jsonRecord(r.legacy_currency_value);
  if (LEGACY_KEYS.every((k) => k in parsed)) return parsed as PlannedDeal["legacyCurrencyValue"];
  const amount = textOrNull(r.amount_source);
  if (!vendor || amount === null) return null;
  const currency = textOrNull(r.currency_source) ?? "USD";
  return {
    amount,
    currency,
    fx_rate_to_usd: currency === "USD" ? "1" : null,
    fx_rate_date: null,
    fx_source: "bigin_import",
  };
}

function checkVendorLinks(state: PlanState, r: Row): void {
  for (const [entity, cid] of [
    ["organization", r.org_canonical_id],
    ["person", r.person_canonical_id],
  ] as const) {
    const key = (cid ?? "").trim();
    if (key !== "" && state.side(entity, key) !== "vendor") {
      state.issue(`vendor deal ${r.canonical_id ?? ""} links a ${entity} that is not vendor`);
    }
  }
}

export function planDeals(
  state: PlanState,
  rows: Row[],
): { deals: PlannedDeal[]; pipelines: PlannedPipeline[] } {
  const deals: PlannedDeal[] = [];
  const pipelines = new Map<string, PlannedPipeline>();
  for (const r of rows) {
    const cid = r.canonical_id ?? "";
    const side = state.side("deal", cid);
    if (side !== "buyer" && side !== "vendor") {
      state.issue(`deal ${cid} needs a buyer or vendor record type`);
      continue;
    }
    const vendor = side === "vendor";
    if (vendor) checkVendorLinks(state, r);
    const name = vendor ? VENDOR_IMPORT_PIPELINE : (textOrNull(r.pipeline) ?? "Imported");
    const key = `${side}:${name}`;
    const stageName = textOrNull(r.stage) ?? "Imported";
    const pipeline = pipelines.get(key) ?? { key, name, recordType: side, stages: [] };
    if (!pipeline.stages.includes(stageName)) pipeline.stages.push(stageName);
    pipelines.set(key, pipeline);
    if (!state.isNew("deal", cid)) continue;

    const { status, recoveredWon } = statusOf(r);
    const createdAt = parseTimestamp(r.created_at);
    const amount = textOrNull(r.amount_usd);
    const labels = splitList(r.tags, /,/);
    if (recoveredWon) labels.push("recovered-won");
    if (textOrNull(r.amount_review) !== null) labels.push("amount-review");
    const customFields: CustomValues = {};
    for (const [field, column] of [
      ["Sub-pipeline", "sub_pipeline"],
      ["Region", "region"],
      ["Course type", "course_type"],
      ["Deal year", "deal_year"],
      ["Product type", "product_type"],
      ["Description", "description"],
    ] as const) {
      state.custom("deal", customFields, field, r[column]);
    }
    const personId = state.link("person", r.person_canonical_id);
    const orgId = state.link("organization", r.org_canonical_id);
    deals.push({
      id: state.assign("deal", cid),
      cid,
      title: textOrNull(r.title) ?? UNNAMED.deal,
      status,
      value: !vendor && amount !== null && AMOUNT.test(amount) ? Number(amount).toFixed(2) : null,
      legacyCurrencyValue: legacyOf(r, vendor),
      expectedCloseDate: parseDateOnly(r.close_date),
      labels,
      sourceChannel: textOrNull(r.source_channel),
      lostReason: status === "lost" ? textOrNull(r.lost_reason) : null,
      wonTime: status === "won" ? (parseTimestamp(r.won_time) ?? createdAt) : null,
      lostTime: status === "lost" ? (parseTimestamp(r.lost_time) ?? createdAt) : null,
      pipelineKey: key,
      stageName,
      personId,
      orgId,
      ownerId: state.owner(r.owner_source),
      createdAt,
      customFields,
    });
  }
  return { deals, pipelines: [...pipelines.values()] };
}

export function planStageHistory(state: PlanState, rows: Row[]): PlannedStageChange[] {
  const out: PlannedStageChange[] = [];
  for (const r of rows) {
    const dealId = state.link("deal", r.deal_canonical_id);
    if (dealId === null) {
      state.skip("stageHistoryWithoutDeal");
      continue;
    }
    const cid = r.source_id ?? "";
    if (cid === "" || !state.isNew("stage_history", cid)) continue;
    out.push({
      id: state.assign("stage_history", cid),
      cid,
      dealId,
      stage: textOrNull(r.moved_to) ?? textOrNull(r.stage) ?? "",
      at: parseTimestamp(r.modified_at),
    });
  }
  return out;
}
