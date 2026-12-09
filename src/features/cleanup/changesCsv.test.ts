import { describe, expect, it } from "vitest";
import { changesCsv } from "./changesCsv";

describe("changesCsv", () => {
  it("writes one row per change and quotes commas and quotes", () => {
    const csv = changesCsv([
      { kind: "deal title", id: "d1", before: 'Acme, "Ltd" deal', after: "Acme" },
    ]);
    expect(csv).toBe('What,Record id,Before,After\ndeal title,d1,"Acme, ""Ltd"" deal",Acme\n');
  });
});
