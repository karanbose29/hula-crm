import { db, pool } from "@/db/client";
import { seedVendorOnboarding } from "@/features/vendor-onboarding/seed";

async function main(): Promise<void> {
  const seeded = await seedVendorOnboarding(db, AbortSignal.timeout(60_000));
  console.warn(
    `vendor onboarding ready: pipeline ${seeded.pipelineId}, role ${seeded.permissionSetId}`,
  );
  await pool.end();
}

void main();
