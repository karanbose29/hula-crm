import { describe, expect, it } from "vitest";
import { cleanDealTitle } from "./dealTitle";

function clean(title: string, extra: Partial<Parameters<typeof cleanDealTitle>[0]> = {}) {
  return cleanDealTitle({ title, personName: null, ownerName: null, orgName: null, ...extra });
}

describe("cleanDealTitle", () => {
  it("removes the word Deal left by the Pipedrive migration", () => {
    expect(clean("Acme Garments deal")).toBe("Acme Garments");
    expect(clean("Deal - Acme Garments")).toBe("Acme Garments");
    expect(clean("Acme Garments Deals")).toBe("Acme Garments");
  });

  it("keeps words that only start with deal", () => {
    expect(clean("Dealers United")).toBe("Dealers United");
  });

  it("removes the contact's and the owner's name", () => {
    expect(clean("Jane Roe - Acme Garments", { personName: "Jane Roe" })).toBe("Acme Garments");
    expect(clean("Acme Garments - Sam Owner", { ownerName: "Sam Owner" })).toBe("Acme Garments");
    expect(clean("Acme Garments jane roe", { personName: "Jane Roe" })).toBe("Acme Garments");
  });

  it("removes a doubled contact name too", () => {
    expect(clean("Acme Garments - Jane Roe", { personName: "Jane Roe Jane Roe" })).toBe(
      "Acme Garments",
    );
  });

  it("removes country names set apart or at the end", () => {
    expect(clean("Acme Garments - United Kingdom")).toBe("Acme Garments");
    expect(clean("Acme Garments (UK)")).toBe("Acme Garments");
    expect(clean("Acme Garments, Germany deal")).toBe("Acme Garments");
    expect(clean("Acme Garments UK")).toBe("Acme Garments");
    expect(clean("Acme Garments New Zealand")).toBe("Acme Garments");
    expect(clean("USA | Acme Garments")).toBe("Acme Garments");
  });

  it("keeps a country word that starts a company name", () => {
    expect(clean("India Knits")).toBe("India Knits");
  });

  it("does not treat a lower-case two-letter word as a country", () => {
    expect(clean("Ship to us")).toBe("Ship to us");
  });

  it("keeps a hyphen inside a name", () => {
    expect(clean("ACME-TEX deal")).toBe("ACME-TEX");
  });

  it("collapses a title written twice", () => {
    expect(clean("Acme Garments Acme Garments deal")).toBe("Acme Garments");
  });

  it("falls back to the company when nothing else is left", () => {
    expect(clean("Jane Roe deal", { personName: "Jane Roe", orgName: "Acme Acme" })).toBe("Acme");
  });

  it("keeps the contact's name when there is no company to fall back to", () => {
    expect(clean("Jane Roe deal", { personName: "Jane Roe" })).toBe("Jane Roe");
    expect(clean("Deal")).toBe("Deal");
  });
});
