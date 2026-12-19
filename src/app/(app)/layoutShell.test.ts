import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const LAYOUT = readFileSync(fileURLToPath(new URL("./layout.tsx", import.meta.url)), "utf8");

describe("app layout", () => {
  it("does not show the upstream Warpdrive release banner", () => {
    expect(LAYOUT).not.toContain("VersionBanner");
  });
});
