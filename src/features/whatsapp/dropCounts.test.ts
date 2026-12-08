import { describe, expect, it } from "vitest";
import { addDrop, type DropCounts, formatDrops } from "./dropCounts";

describe("drop counts", () => {
  it("adds up reasons and prints them as one log-friendly line", () => {
    const counts: DropCounts = {};
    addDrop(counts, "group");
    addDrop(counts, "group");
    addDrop(counts, "notContact", 3);
    expect(formatDrops(counts)).toBe("group=2 notContact=3");
  });
});
