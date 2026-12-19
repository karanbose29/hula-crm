import { describe, expect, it } from "vitest";
import { hasUsableLostReason } from "./lostReasonRule";

describe("hasUsableLostReason", () => {
  it("accepts a preset reason on its own", () => {
    expect(hasUsableLostReason("Price too high", null)).toBe(true);
  });

  it("accepts a written reason on its own", () => {
    expect(hasUsableLostReason(null, "Buyer went quiet")).toBe(true);
  });

  it("refuses no reason, or only blank text", () => {
    expect(hasUsableLostReason(null, null)).toBe(false);
    expect(hasUsableLostReason(null, "   ")).toBe(false);
  });

  it("needs a description when the preset is Other, in any letter case", () => {
    expect(hasUsableLostReason("other", null)).toBe(false);
    expect(hasUsableLostReason(" Other ", "Closed the brand")).toBe(true);
  });
});
