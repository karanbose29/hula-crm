import { describe, expect, it } from "vitest";
import { nextStepLine } from "./nextStepLine";

const NOW = new Date("2026-12-19T10:00:00Z");

describe("nextStepLine", () => {
  it("says there is no next step when nothing is scheduled", () => {
    expect(nextStepLine(null, null, NOW)).toEqual({
      kind: "none",
      word: "No next step",
      text: null,
    });
  });

  it("counts overdue days in the word and keeps the activity title as the text", () => {
    expect(nextStepLine(new Date("2026-12-17T09:00:00Z"), "Send costing", NOW)).toEqual({
      kind: "overdue",
      word: "Overdue 2d",
      text: "Send costing",
    });
  });

  it("says Today for an activity due today", () => {
    expect(nextStepLine(new Date("2026-12-19T15:00:00Z"), "Confirm trims", NOW)).toEqual({
      kind: "today",
      word: "Today",
      text: "Confirm trims",
    });
  });

  it("names the weekday and date of an upcoming activity", () => {
    expect(nextStepLine(new Date("2026-12-22T09:00:00Z"), "Intro call", NOW)).toEqual({
      kind: "upcoming",
      word: "Tue 22 Dec",
      text: "Intro call",
    });
  });

  it("falls back to the word Activity when a scheduled activity has no title", () => {
    expect(nextStepLine(new Date("2026-12-22T09:00:00Z"), null, NOW).text).toBe("Activity");
  });
});
