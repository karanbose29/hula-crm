import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = __dirname;

const INTERNAL_NAMES = [
  'default("warpdrive")',
  'serverInfo: { name: "warpdrive"',
  'new McpServer({ name: "warpdrive"',
  "docs.warpdrivecrm.com",
  "warpdrive.invalid",
  "sneg55/warpdrive",
  "warpdrive-version-check",
  "warpdrive.dismissed_version",
  "warpdrive {latest} is available",
  "warpdrive:open-search",
  "meet.warpdrive.app",
  "Warpdrive fork of agentic inbox",
  "WARPDRIVE_CAPABILITY",
  "warpdrive: number",
  "warpdrive: z.number()",
  "warpdrive: 1",
  "is not the warpdrive fork",
  "r.value.warpdrive",
  "warpdrive.rateLimiters",
  "warpdrive.jobs.boss",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    if (!/\.(ts|tsx)$/.test(name) || /\.test\.(ts|tsx)$/.test(name)) return [];
    return [path];
  });
}

describe("product name", () => {
  it("shows Hula CRM to people, keeping Warpdrive only in internal names", () => {
    const offenders = sourceFiles(SRC).flatMap((path) =>
      readFileSync(path, "utf8")
        .split("\n")
        .filter((line) => /warpdrive/i.test(line))
        .filter((line) => !INTERNAL_NAMES.some((name) => line.includes(name)))
        .map((line) => `${path.slice(SRC.length + 1)}: ${line.trim()}`),
    );
    expect(offenders).toEqual([]);
  });
});
