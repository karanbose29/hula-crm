import type { BiginStage, BiginSubPipeline } from "./biginDefinitions";

export type StageMatchKind = "display" | "alias" | "normalized" | "unknown";
export type CloseStatus = "won" | "lost" | null;

export interface StageMatch {
  kind: StageMatchKind;
  stage: BiginStage | null;
}

export function normalizeStageName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function closesAsOf(stage: BiginStage): CloseStatus {
  if (stage.forecast_type === "Closed Won") return "won";
  if (stage.forecast_type === "Closed Lost") return "lost";
  return null;
}

export function matchStage(name: string, sub: BiginSubPipeline): StageMatch {
  const trimmed = name.trim();
  const display = sub.stages.find((s) => s.display_value === trimmed);
  if (display !== undefined) return { kind: "display", stage: display };
  const alias = sub.stages.find((s) => s.actual_value === trimmed);
  if (alias !== undefined) return { kind: "alias", stage: alias };
  const key = normalizeStageName(trimmed);
  const loose = sub.stages.find(
    (s) =>
      normalizeStageName(s.display_value) === key || normalizeStageName(s.actual_value) === key,
  );
  if (loose !== undefined) return { kind: "normalized", stage: loose };
  return { kind: "unknown", stage: null };
}

export function isStrictlyIncreasing(values: readonly number[]): boolean {
  return values.every((v, i) => i === 0 || v > (values[i - 1] ?? Number.NEGATIVE_INFINITY));
}
