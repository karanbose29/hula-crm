import { describe, expect, it } from "vitest";
import { PRODUCT_TYPES } from "@/constants/productTypes";
import { guessProductTypes, productTypeTags } from "./productTypes";

describe("guessProductTypes", () => {
  it("finds product types named in a deal title", () => {
    expect(guessProductTypes("Brand X - Hoodies and T-shirts SS27")).toEqual([
      "tshirts",
      "hoodies",
    ]);
    expect(guessProductTypes("School uniforms 2026")).toEqual(["uniforms"]);
    expect(guessProductTypes("Knitted sweaters, beanies")).toEqual(["knits", "caps"]);
  });

  it("does not read a T-shirt as a shirt", () => {
    expect(guessProductTypes("Tee shirts and T-shirt order")).toEqual(["tshirts"]);
    expect(guessProductTypes("Oxford shirts")).toEqual(["shirts"]);
  });

  it("does not match words that only contain a keyword", () => {
    expect(guessProductTypes("Capital Partners intro call")).toEqual([]);
    expect(guessProductTypes("Hatfield brand bagel shop")).toEqual([]);
    expect(guessProductTypes("Address book")).toEqual([]);
  });

  it("never guesses Other", () => {
    expect(guessProductTypes("Misc samples")).toEqual([]);
  });
});

describe("productTypeTags", () => {
  it("turns stored option ids into labelled icons, in list order", () => {
    expect(productTypeTags(["caps", "tshirts"])).toEqual([
      { id: "tshirts", label: "T-shirts", icon: "👕" },
      { id: "caps", label: "Caps & Hats", icon: "🧢" },
    ]);
  });

  it("drops unknown ids and repeated ids", () => {
    expect(productTypeTags(["tshirts", "tshirts", "spaceships"])).toEqual([
      { id: "tshirts", label: "T-shirts", icon: "👕" },
    ]);
  });

  it("reads an old free-text value by keyword", () => {
    expect(productTypeTags("Dresses")).toEqual([{ id: "dresses", label: "Dresses", icon: "👗" }]);
  });

  it("returns nothing for empty or unusable values", () => {
    expect(productTypeTags(null)).toEqual([]);
    expect(productTypeTags(undefined)).toEqual([]);
    expect(productTypeTags("")).toEqual([]);
    expect(productTypeTags(42)).toEqual([]);
  });

  it("has a unique id for every product type", () => {
    const ids = PRODUCT_TYPES.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
