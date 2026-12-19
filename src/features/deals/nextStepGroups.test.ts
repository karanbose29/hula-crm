import { describe, expect, it } from "vitest";
import { dueChoices, groupNextSteps, pickStepType } from "./nextStepGroups";

const NOW = new Date("2026-12-19T10:00:00Z");
const card = (id: string, at: string | null, status: "open" | "won" | "lost" = "open") => ({
  id,
  status,
  nextActivityAt: at === null ? null : new Date(at),
});

describe("groupNextSteps", () => {
  it("sorts open deals into overdue, today and no next step, oldest overdue first", () => {
    const groups = groupNextSteps(
      [
        card("later", "2026-12-23T09:00:00Z"),
        card("od1", "2026-12-17T09:00:00Z"),
        card("none", null),
        card("today", "2026-12-19T15:00:00Z"),
        card("od2", "2026-12-12T09:00:00Z"),
      ],
      NOW,
    );
    expect(groups.overdue.map((c) => c.id)).toEqual(["od2", "od1"]);
    expect(groups.today.map((c) => c.id)).toEqual(["today"]);
    expect(groups.none.map((c) => c.id)).toEqual(["none"]);
  });

  it("leaves out upcoming steps and closed deals", () => {
    const groups = groupNextSteps(
      [card("later", "2026-12-23T09:00:00Z"), card("won", null, "won"), card("lost", null, "lost")],
      NOW,
    );
    expect([...groups.overdue, ...groups.today, ...groups.none]).toEqual([]);
  });
});

describe("dueChoices", () => {
  it("offers today, tomorrow and a week out as local calendar dates", () => {
    expect(dueChoices(new Date(2026, 11, 31, 22, 0))).toEqual([
      { label: "Today", date: "2026-12-31" },
      { label: "Tomorrow", date: "2027-01-01" },
      { label: "Next week", date: "2027-01-07" },
    ]);
  });
});

describe("pickStepType", () => {
  it("prefers the task type, then the first type, then none", () => {
    expect(
      pickStepType([
        { id: "c", key: "call" },
        { id: "t", key: "task" },
      ]),
    ).toBe("t");
    expect(pickStepType([{ id: "c", key: "call" }])).toBe("c");
    expect(pickStepType([])).toBeNull();
  });
});
