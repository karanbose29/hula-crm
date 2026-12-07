import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

const ROOT = new URL("../../", import.meta.url).pathname;
const SRC = join(ROOT, "src");

const UNBOUND_DB_ROUTES_REVIEWED = [
  "src/app/api/health/route.ts",
  "src/app/auth/callback/google/route.ts",
  "src/app/auth/callback/oidc/route.ts",
  "src/app/auth/dev-login/route.ts",
  "src/app/auth/logout/route.ts",
  "src/app/oauth/authorize/consent/page.tsx",
  "src/app/oauth/authorize/route.ts",
  "src/app/oauth/register/route.ts",
  "src/app/oauth/token/route.ts",
  "src/app/t/click/[token]/route.ts",
  "src/app/t/open/[token]/route.ts",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    if (!/\.tsx?$/.test(name) || /\.test(-helpers)?\.tsx?$/.test(name)) return [];
    return [path];
  });
}

const files = sourceFiles(SRC).map((path) => ({
  path: relative(ROOT, path),
  text: readFileSync(path, "utf8"),
}));

it("binds the request's actor wherever a request context is created", () => {
  const unbound = files
    .filter((f) => f.path !== "src/server/trpc/context.ts")
    .filter((f) =>
      f.text
        .split("\n")
        .some((line) => line.includes("createContext()") && !line.includes("bindDbActor(")),
    )
    .map((f) => f.path);
  expect(unbound).toEqual([]);
});

it("app routes and pages that use the database directly bind an actor or are reviewed", () => {
  const direct = files
    .filter((f) => f.path.startsWith("src/app/"))
    .filter((f) => /import \{[^}]*\bdb\b[^}]*\} from "@\/db\/client"/.test(f.text))
    .filter((f) => !f.text.includes("bindDbActor(") && !f.text.includes("runAsDbActor("))
    .map((f) => f.path)
    .sort();
  expect(direct).toEqual([...UNBOUND_DB_ROUTES_REVIEWED].sort());
});
