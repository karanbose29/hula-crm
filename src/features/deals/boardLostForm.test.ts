import { describe, expect, it } from "vitest";
import { lostFormError } from "./boardLostForm";

const PRESETS = [
  { id: "r1", name: "Price too high" },
  { id: "r2", name: "Other" },
];

describe("lostFormError", () => {
  it("requires a preset reason when the company has presets", () => {
    expect(lostFormError({ reasonId: "", comment: "", options: PRESETS })).toBe(
      "Choose why this deal was lost.",
    );
  });

  it("accepts a preset reason with no comment", () => {
    expect(lostFormError({ reasonId: "r1", comment: "", options: PRESETS })).toBeNull();
  });

  it("asks for a description when the preset is Other", () => {
    expect(lostFormError({ reasonId: "r2", comment: "  ", options: PRESETS })).toBe(
      "Describe the reason.",
    );
    expect(lostFormError({ reasonId: "r2", comment: "Buyer closed", options: PRESETS })).toBeNull();
  });

  it("requires a written reason when the company has no presets", () => {
    expect(lostFormError({ reasonId: "", comment: "", options: [] })).toBe(
      "Describe why this deal was lost.",
    );
    expect(lostFormError({ reasonId: "", comment: "Went quiet", options: [] })).toBeNull();
  });
});
