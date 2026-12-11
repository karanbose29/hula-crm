import { describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { parseEvidence } from "./evidence";

const good = {
  checkedOn: "2026-12-11",
  items: [
    {
      orgId: "00000000-0000-4000-8000-000000000001",
      field: "domain",
      value: "acme-knits.example",
      sourceUrl: "https://acme-knits.example/",
      confidence: "high",
      basis: "fact",
    },
  ],
};

describe("parseEvidence", () => {
  it("accepts a well-formed file", () => {
    expect(parseEvidence(good).ok).toBe(true);
  });

  it("rejects low confidence, plain http sources and unknown fields", () => {
    for (const change of [
      { confidence: "low" },
      { sourceUrl: "http://acme-knits.example/" },
      { field: "phone" },
    ]) {
      const r = parseEvidence({ ...good, items: [{ ...good.items[0], ...change }] });
      expect(r.ok ? null : r.error.id).toBe(ERROR_IDS.HULA_PILOT_EVIDENCE_INVALID);
    }
  });
});
