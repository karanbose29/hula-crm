import { describe, expect, it } from "vitest";
import { movablePipelines } from "./movablePipelines";

const pipe = (id: string, recordType?: string) => ({ id, name: id, recordType, stages: [] });

describe("movablePipelines", () => {
  it("offers the current pipeline and others of the same record type, current first", () => {
    const list = [pipe("v1", "vendor"), pipe("b2", "buyer"), pipe("b1", "buyer")];
    expect(movablePipelines(list, "b1").map((p) => p.id)).toEqual(["b1", "b2"]);
  });

  it("offers only the current pipeline when its record type is unknown", () => {
    expect(movablePipelines([pipe("a"), pipe("b")], "a").map((p) => p.id)).toEqual(["a"]);
  });
});
