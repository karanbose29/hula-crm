import { describe, expect, it } from "vitest";
import { countryFlag } from "./countryFlag";

describe("countryFlag", () => {
  it("turns an English country name into its flag", () => {
    expect(countryFlag("Germany")).toEqual({ label: "Germany", flag: "🇩🇪" });
  });

  it("ignores case and surrounding spaces", () => {
    expect(countryFlag("  united kingdom ")).toEqual({ label: "united kingdom", flag: "🇬🇧" });
  });

  it("understands the short names sales people type", () => {
    expect(countryFlag("UK")?.flag).toBe("🇬🇧");
    expect(countryFlag("USA")?.flag).toBe("🇺🇸");
    expect(countryFlag("NZ")?.flag).toBe("🇳🇿");
    expect(countryFlag("UAE")?.flag).toBe("🇦🇪");
  });

  it("uses the current code when an old code shares the name", () => {
    expect(countryFlag("Myanmar")?.flag).toBe("🇲🇲");
    expect(countryFlag("Burma")?.flag).toBe("🇲🇲");
    expect(countryFlag("United Kingdom")?.flag).toBe("🇬🇧");
  });

  it("accepts a two-letter country code", () => {
    expect(countryFlag("in")?.flag).toBe("🇮🇳");
  });

  it("keeps a region that is not a country as text with no flag", () => {
    expect(countryFlag("Europe")).toEqual({ label: "Europe", flag: null });
  });

  it("returns nothing for an empty value", () => {
    expect(countryFlag("   ")).toBeNull();
    expect(countryFlag(null)).toBeNull();
  });
});
