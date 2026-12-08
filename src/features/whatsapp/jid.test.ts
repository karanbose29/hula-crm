import { describe, expect, it } from "vitest";
import { jidToE164 } from "./jid";

describe("jidToE164", () => {
  it("turns a personal chat id into an E.164 number", () => {
    expect(jidToE164("15551230000@s.whatsapp.net")).toBe("+15551230000");
  });

  it("drops the device suffix on a personal chat id", () => {
    expect(jidToE164("15551230000:12@s.whatsapp.net")).toBe("+15551230000");
  });

  it("ignores groups, broadcasts, status and hidden ids", () => {
    expect(jidToE164("120363000000000000@g.us")).toBeNull();
    expect(jidToE164("status@broadcast")).toBeNull();
    expect(jidToE164("1234567890@broadcast")).toBeNull();
    expect(jidToE164("98765432101234@lid")).toBeNull();
  });

  it("rejects numbers that are not valid E.164", () => {
    expect(jidToE164("0123@s.whatsapp.net")).toBeNull();
    expect(jidToE164("12@s.whatsapp.net")).toBeNull();
    expect(jidToE164("")).toBeNull();
  });
});
