import { describe, expect, it } from "vitest";
import { undouble } from "./undouble";

describe("undouble", () => {
  it("collapses a name written twice", () => {
    expect(undouble("ACME-TEX INTERNATIONAL ACME-TEX INTERNATIONAL")).toBe(
      "ACME-TEX INTERNATIONAL",
    );
    expect(undouble("Jane Roe Jane Roe")).toBe("Jane Roe");
  });

  it("ignores case and commas when comparing the halves", () => {
    expect(undouble("Jane, Roe, jane, roe")).toBe("Jane Roe");
  });

  it("leaves names that are not doubled alone", () => {
    expect(undouble("Jane Roe")).toBe("Jane Roe");
    expect(undouble("Roe Roe Jane")).toBe("Roe Roe Jane");
    expect(undouble("  Jane   Roe ")).toBe("Jane Roe");
    expect(undouble("")).toBe("");
  });

  it("collapses a single repeated word", () => {
    expect(undouble("Acme Acme")).toBe("Acme");
  });
});
