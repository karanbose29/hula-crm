import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const CSS = readFileSync(fileURLToPath(new URL("./globals.css", import.meta.url)), "utf8");

function block(selector: string): string {
  const start = CSS.indexOf(`  ${selector} {`);
  return CSS.slice(start, CSS.indexOf("\n  }", start));
}

function token(scope: string, name: string): string | undefined {
  return new RegExp(`--${name}:\\s*([^;]+);`).exec(scope)?.[1]?.trim();
}

describe("primary action colour", () => {
  const light = block(":root");
  const dark = block(".dark");

  it("uses Hula indigo with white ink in light mode", () => {
    expect(token(light, "action")).toBe("#19225d");
    expect(token(light, "action-foreground")).toBe("#ffffff");
    expect(token(light, "save")).toBe("#19225d");
  });

  it("uses light indigo with dark ink in dark mode", () => {
    expect(token(dark, "action")).toBe("#a5b0f5");
    expect(token(dark, "action-foreground")).toBe("#0b0f14");
  });

  it("keeps the dark-mode save fill dark enough for its fixed white ink", () => {
    expect(token(dark, "save")).toBe("#3b48c4");
  });

  it("leaves success green, which marks won deals rather than buttons", () => {
    expect(token(light, "success")).toBe("162.9 93.5% 24.3%");
  });
});
