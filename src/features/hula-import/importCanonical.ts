import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { importBatches, importExternalIds, users } from "@/db/schema";
import { invalidateDefsCache } from "@/features/custom-fields/defsRepo";
import { err, ok, type Result } from "@/types/result";
import { buildPlan } from "./plan";
import {
  ENTITY_KEYS,
  type EntityKey,
  IMPORT_SOURCE_KEY,
  type ImportPlan,
  type PlanContext,
} from "./planTypes";
import { type CanonicalInput, readCanonical } from "./readCanonical";
import {
  ensureActivityTypes,
  ensureCustomFields,
  ensureLabels,
  ensurePipelines,
} from "./writeCatalog";
import { writeRows } from "./writeRows";

export interface ImportCanonicalOptions extends CanonicalInput {
  runAsEmail: string;
  apply: boolean;
}

export interface ImportSummary {
  applied: boolean;
  counts: Record<string, number>;
  unmappedOwners: Record<string, number>;
  skipped: Record<string, number>;
}

function unknownUser(email: string, reason: string): AppError {
  return new AppError(ERROR_IDS.IMPORT_CANONICAL_USER_UNKNOWN, reason, { email });
}

async function resolveUsers(
  db: Db,
  opts: ImportCanonicalOptions,
  owners: Record<string, string>,
  signal: AbortSignal,
): Promise<Result<{ fallbackUserId: string; ownerIds: Map<string, string> }, AppError>> {
  const emails = [
    ...new Set([opts.runAsEmail, ...Object.values(owners)].map((e) => e.toLowerCase())),
  ];
  const rows = await db
    .select({ id: users.id, email: users.email, isAdmin: users.isAdmin, isActive: users.isActive })
    .from(users)
    .where(inArray(users.email, emails));
  signal.throwIfAborted();
  const byEmail = new Map(rows.map((r) => [r.email.toLowerCase(), r]));
  const runAs = byEmail.get(opts.runAsEmail.toLowerCase());
  if (runAs === undefined || !runAs.isActive || !runAs.isAdmin)
    return err(unknownUser(opts.runAsEmail, "the importing user must be an active admin"));
  const ownerIds = new Map<string, string>();
  for (const [name, email] of Object.entries(owners)) {
    const user = byEmail.get(email.toLowerCase());
    if (user === undefined) return err(unknownUser(email, "an owner email is not a CRM user"));
    ownerIds.set(name, user.id);
  }
  return ok({ fallbackUserId: runAs.id, ownerIds });
}

async function existingIds(
  db: Db,
  signal: AbortSignal,
): Promise<Record<EntityKey, Map<string, string>>> {
  const out = Object.fromEntries(ENTITY_KEYS.map((k) => [k, new Map<string, string>()])) as Record<
    EntityKey,
    Map<string, string>
  >;
  const rows = await db
    .select({
      entity: importExternalIds.entity,
      externalId: importExternalIds.externalId,
      localId: importExternalIds.localId,
    })
    .from(importExternalIds)
    .where(eq(importExternalIds.source, IMPORT_SOURCE_KEY));
  signal.throwIfAborted();
  for (const r of rows) {
    const entity = ENTITY_KEYS.find((k) => k === r.entity);
    if (entity !== undefined) out[entity].set(r.externalId, r.localId);
  }
  return out;
}

function countsOf(plan: ImportPlan): Record<string, number> {
  return {
    organizations: plan.organizations.length,
    persons: plan.persons.length,
    deals: plan.deals.length,
    notes: plan.notes.length,
    activities: plan.activities.length,
    stageHistory: plan.stageHistory.length,
    pipelines: plan.pipelines.length,
  };
}

async function applyPlan(
  db: Db,
  plan: ImportPlan,
  userId: string,
  signal: AbortSignal,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [batch] = await tx
      .insert(importBatches)
      .values({
        targetEntity: IMPORT_SOURCE_KEY,
        filename: IMPORT_SOURCE_KEY,
        status: "completed",
        createdBy: userId,
      })
      .returning({ id: importBatches.id });
    if (batch === undefined)
      throw new AppError(ERROR_IDS.DB_INVARIANT, "import batch insert returned no row", {});
    for (const target of ["organization", "person", "deal"] as const)
      await ensureCustomFields(tx, target, plan.customFieldNames[target], signal);
    const labelIds = {
      organization: await ensureLabels(
        tx,
        "organization",
        new Set(plan.organizations.flatMap((r) => r.labels)),
        signal,
      ),
      person: await ensureLabels(
        tx,
        "person",
        new Set(plan.persons.flatMap((r) => r.labels)),
        signal,
      ),
      deal: await ensureLabels(tx, "deal", new Set(plan.deals.flatMap((r) => r.labels)), signal),
    };
    const pipelines = await ensurePipelines(tx, plan.pipelines, signal);
    const activityTypeIds = await ensureActivityTypes(
      tx,
      new Set(plan.activities.map((a) => a.typeName)),
      signal,
    );
    await writeRows(tx, plan, { batchId: batch.id, pipelines, labelIds, activityTypeIds }, signal);
  });
  invalidateDefsCache(db);
}

export async function importCanonical(
  db: Db,
  opts: ImportCanonicalOptions,
  signal: AbortSignal,
): Promise<Result<ImportSummary, AppError>> {
  const data = await readCanonical(opts, signal);
  if (!data.ok) return data;
  const resolved = await resolveUsers(db, opts, data.value.owners, signal);
  if (!resolved.ok) return resolved;
  const ctx: PlanContext = {
    ...resolved.value,
    existing: await existingIds(db, signal),
    newId: randomUUID,
  };
  const { plan, report } = buildPlan(data.value, ctx);
  if (report.issues.length > 0) {
    return err(
      new AppError(
        ERROR_IDS.IMPORT_CANONICAL_PLAN_INVALID,
        "the import plan has problems; nothing was written",
        { issues: report.issues },
      ),
    );
  }
  if (opts.apply) await applyPlan(db, plan, resolved.value.fallbackUserId, signal);
  return ok({
    applied: opts.apply,
    counts: countsOf(plan),
    unmappedOwners: report.unmappedOwners,
    skipped: report.skipped,
  });
}
