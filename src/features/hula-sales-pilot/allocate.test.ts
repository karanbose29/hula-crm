import { describe, expect, it } from "vitest";
import { allocateSample } from "./allocate";

describe("allocateSample", () => {
  it("gives every stage with deals at least one place and splits the rest by size", () => {
    const quotas = allocateSample(
      [
        { stageId: "a", deals: 195 },
        { stageId: "b", deals: 22 },
        { stageId: "c", deals: 3 },
        { stageId: "d", deals: 1 },
        { stageId: "e", deals: 0 },
      ],
      40,
    );
    expect(quotas.get("e")).toBeUndefined();
    expect(quotas.get("d")).toBe(1);
    expect(quotas.get("c")).toBeGreaterThanOrEqual(1);
    expect([...quotas.values()].reduce((a, b) => a + b, 0)).toBe(40);
    expect(quotas.get("a")).toBeGreaterThan(quotas.get("b") ?? 0);
  });

  it("never asks a stage for more deals than it has", () => {
    const quotas = allocateSample(
      [
        { stageId: "a", deals: 2 },
        { stageId: "b", deals: 3 },
      ],
      40,
    );
    expect(quotas).toEqual(
      new Map([
        ["a", 2],
        ["b", 3],
      ]),
    );
  });
});
