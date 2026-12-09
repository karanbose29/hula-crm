import type { BiginDefinitions } from "./biginDefinitions";

type Forecast = "Open" | "Closed Won" | "Closed Lost";

const stage = (sequence: number, id: string, display: string, actual: string, f: Forecast) => ({
  sequence,
  id,
  display_value: display,
  actual_value: actual,
  forecast_type: f,
});

const OPEN_STAGES = [
  ["s1", "Enquiry", "Qualification"],
  ["s2", "Quote Sent", "Proposal/Price Quote"],
  ["s3", "Follow-up-A", "Follow Up-A"],
  ["s4", "Sampling", "Sampling"],
] as const;

export function syntheticDefinitions(): BiginDefinitions {
  const standard = [
    ...OPEN_STAGES.map(([id, d, a], i) => stage(i + 1, id, d, a, "Open")),
    stage(5, "w", "Closed Won", "Closed Won", "Closed Won"),
    stage(6, "l", "Closed Lost", "Closed Lost", "Closed Lost"),
  ];
  const suppliers = [
    stage(1, "s3", "Follow-up-A", "Follow Up-A", "Open"),
    stage(2, "s2", "Quote Sent", "Proposal/Price Quote", "Open"),
    stage(3, "w", "Closed Won", "Closed Won", "Closed Won"),
    stage(4, "l", "Closed Lost", "Closed Lost", "Closed Lost"),
    stage(5, "h", "Closed Parked", "Closed Parked", "Closed Won"),
  ];
  return {
    observed_at: "2026-01-01T00:00:00+00:00",
    pipelines: [
      {
        name: "Trade",
        id: "p1",
        sequence: 1,
        sub_pipelines: [
          { name: "Trade Standard", id: "sp1", default: true, stages: standard },
          { name: "Suppliers", id: "sp2", default: false, stages: suppliers },
        ],
      },
    ],
  };
}
