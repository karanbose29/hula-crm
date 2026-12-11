import { describe, expect, it } from "vitest";
import { combineEmails, combinePhones } from "./contactPoints";

const point = (value: string, primary = false, label = "work") => ({ label, value, primary });

describe("combineEmails", () => {
  it("keeps each address once, ignoring case and spaces", () => {
    const out = combineEmails([
      point("Jane@Acme.example", true),
      point(" jane@acme.example ", true, "home"),
      point("jane@other.example", true),
    ]);
    expect(out.map((e) => e.value)).toEqual(["Jane@Acme.example", "jane@other.example"]);
  });

  it("leaves exactly one primary, the first one marked", () => {
    const out = combineEmails([
      point("a@x.example"),
      point("b@x.example", true),
      point("c@x.example", true),
    ]);
    expect(out.map((e) => e.primary)).toEqual([false, true, false]);
  });

  it("makes the first address primary when none is marked", () => {
    const out = combineEmails([point("a@x.example"), point("b@x.example")]);
    expect(out.map((e) => e.primary)).toEqual([true, false]);
  });
});

describe("combinePhones", () => {
  it("treats the same number written differently as one", () => {
    const out = combinePhones([point("+44 20 7946 0000", true), point("020 7946 0000", true)]);
    expect(out).toEqual([point("+44 20 7946 0000", true)]);
  });

  it("keeps different numbers as phone 1 and phone 2", () => {
    const out = combinePhones([point("+44 20 7946 0000"), point("+1 212 555 0100")]);
    expect(out.map((p) => p.value)).toEqual(["+44 20 7946 0000", "+1 212 555 0100"]);
  });

  it("drops blank entries", () => {
    expect(combinePhones([point("  "), point("+1 212 555 0100")])).toHaveLength(1);
  });
});
