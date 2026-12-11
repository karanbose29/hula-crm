import { build } from "esbuild";

const entries = [
  { in: "src/entrypoints/ws.ts", out: "dist/ws.mjs" },
  { in: "src/entrypoints/worker.ts", out: "dist/worker.mjs" },
  { in: "src/entrypoints/migrate.ts", out: "dist/migrate.mjs" },
  { in: "src/entrypoints/sweepSpam.ts", out: "dist/sweep-spam.mjs" },
  { in: "src/entrypoints/seedVendorOnboarding.ts", out: "dist/seed-vendor-onboarding.mjs" },
  { in: "src/entrypoints/importCanonical.ts", out: "dist/import-canonical.mjs" },
  { in: "src/entrypoints/auditCrm.ts", out: "dist/audit-crm.mjs" },
  { in: "src/entrypoints/repairStages.ts", out: "dist/repair-stages.mjs" },
  { in: "src/entrypoints/salesPilot.ts", out: "dist/sales-pilot.mjs" },
  { in: "src/entrypoints/setupProductTypes.ts", out: "dist/setup-product-types.mjs" },
  { in: "src/entrypoints/cleanupNames.ts", out: "dist/cleanup-names.mjs" },
];

await Promise.all(
  entries.map((entry) =>
    build({
      entryPoints: [entry.in],
      outfile: entry.out,
      bundle: true,
      platform: "node",
      format: "esm",
      target: "node24",
      packages: "external",
      logLevel: "info",
    }),
  ),
);
