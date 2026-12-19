import { describe, expect, it } from "vitest";
import { cardAlerts } from "./cardAlerts";

const labels = (input: Parameters<typeof cardAlerts>[0]): string[] =>
  cardAlerts(input).map((a) => a.label);

describe("cardAlerts", () => {
  it("raises nothing for a deal with a value and a product type", () => {
    expect(labels({ value: "100.00", productTypes: ["knits"], productTypeExpected: true })).toEqual(
      [],
    );
  });

  it("flags an unknown product type only where one is expected", () => {
    expect(labels({ value: "100.00", productTypes: null, productTypeExpected: true })).toEqual([
      "Product type unknown",
    ]);
    expect(labels({ value: "100.00", productTypes: null, productTypeExpected: false })).toEqual([]);
  });

  it("flags a deal with no value", () => {
    expect(labels({ value: null, productTypes: ["knits"], productTypeExpected: true })).toEqual([
      "No value",
    ]);
  });

  it("lists product type before value when both are missing", () => {
    expect(labels({ value: null, productTypes: [], productTypeExpected: true })).toEqual([
      "Product type unknown",
      "No value",
    ]);
  });
});
