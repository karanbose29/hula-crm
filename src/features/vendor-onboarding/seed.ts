import { and, eq, sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { PermissionFlagKey } from "@/constants/permissionFlags";
import {
  VENDOR_ONBOARDING_FLAGS,
  VENDOR_ONBOARDING_ROLE_NAME,
  VENDOR_ONBOARDING_STAGES,
  VENDOR_PIPELINE_NAME,
} from "@/constants/recordTypes";
import type { Db } from "@/db/client";
import { permissionSets, pipelines, stages } from "@/db/schema";

export interface VendorOnboardingSeed {
  pipelineId: string;
  permissionSetId: string;
}

async function ensurePipeline(db: Db, signal: AbortSignal): Promise<string> {
  const [existing] = await db
    .select({ id: pipelines.id })
    .from(pipelines)
    .where(and(eq(pipelines.name, VENDOR_PIPELINE_NAME), eq(pipelines.recordType, "vendor")));
  signal.throwIfAborted();
  if (existing !== undefined) return existing.id;
  const [created] = await db
    .insert(pipelines)
    .values({
      name: VENDOR_PIPELINE_NAME,
      recordType: "vendor",
      order: sql`coalesce((select max("order") + 1 from pipelines), 0)`,
    })
    .returning({ id: pipelines.id });
  signal.throwIfAborted();
  if (created === undefined) {
    throw new AppError(ERROR_IDS.DB_INVARIANT, "vendor pipeline insert returned no row", {});
  }
  await db.insert(stages).values(
    VENDOR_ONBOARDING_STAGES.map((stage, order) => ({
      pipelineId: created.id,
      name: stage.name,
      order,
      closesAs: stage.closesAs,
    })),
  );
  signal.throwIfAborted();
  return created.id;
}

async function ensurePermissionSet(db: Db, signal: AbortSignal): Promise<string> {
  const flags: Partial<Record<PermissionFlagKey, boolean>> = {};
  for (const flag of VENDOR_ONBOARDING_FLAGS) flags[flag] = true;
  const [row] = await db
    .insert(permissionSets)
    .values({ name: VENDOR_ONBOARDING_ROLE_NAME, flags, recordScope: "vendor" })
    .onConflictDoUpdate({ target: permissionSets.name, set: { recordScope: "vendor" } })
    .returning({ id: permissionSets.id });
  signal.throwIfAborted();
  if (row === undefined) {
    throw new AppError(ERROR_IDS.DB_INVARIANT, "vendor permission set upsert returned no row", {});
  }
  return row.id;
}

export async function seedVendorOnboarding(
  db: Db,
  signal: AbortSignal,
): Promise<VendorOnboardingSeed> {
  const pipelineId = await ensurePipeline(db, signal);
  const permissionSetId = await ensurePermissionSet(db, signal);
  return { pipelineId, permissionSetId };
}
