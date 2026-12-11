import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { PILOT_COLUMN, PILOT_PROVIDER_LABEL, PILOT_SOURCE, type PilotField } from "@/constants/hulaPilot";
import { changeLogs, type NewOrganization, organizations, pipelines } from "@/db/schema";
import { firstAdminActor } from "@/features/cleanup/cleanupActor";
import type { Tx } from "@/features/hula-stage-repair/stageRepairRepo";
import type { Fill, OrgSnapshot } from "./planEnrichment";

export interface PilotLogValue {
  value: string | null;
  providers: string[];
  run: string;
  source: string;
  sourceUrl?: string;
  checkedOn?: string;
  confidence?: string;
  basis?: string;
  note?: string;
}

export async function findPipelineIds(tx: Tx, name: string, signal: AbortSignal): Promise<string[]> {
  const rows = await tx.select({ id: pipelines.id }).from(pipelines).where(eq(pipelines.name, name));
  signal.throwIfAborted();
  return rows.map((r) => r.id);
}

export async function loadSnapshots(
  tx: Tx,
  orgIds: string[],
  inScope: ReadonlySet<string>,
  lock: boolean,
  signal: AbortSignal,
): Promise<Map<string, OrgSnapshot>> {
  if (orgIds.length === 0) return new Map();
  const q = tx
    .select({
      id: organizations.id,
      domain: organizations.domain,
      industry: organizations.industry,
      linkedinUrl: organizations.linkedinUrl,
    })
    .from(organizations)
    .where(and(inArray(organizations.id, orgIds), isNull(organizations.deletedAt)));
  const rows = lock ? await q.for("update") : await q;
  signal.throwIfAborted();
  return new Map(rows.map((r) => [r.id, { ...r, inScope: inScope.has(r.id) }]));
}

export async function writeFill(
  tx: Tx,
  fill: Fill,
  meta: { run: string; checkedOn: string; actorId: string | null },
): Promise<void> {
  const column = organizations[PILOT_COLUMN[fill.field]];
  await tx
    .update(organizations)
    .set(orgPatch(fill.field, fill.value))
    .where(
      and(
        eq(organizations.id, fill.orgId),
        sql`nullif(btrim(${column}), '') is null`,
      ),
    );
  const e = fill.evidence;
  const newValue: PilotLogValue = {
    value: fill.value,
    providers: [PILOT_PROVIDER_LABEL],
    run: meta.run,
    source: PILOT_SOURCE,
    sourceUrl: e.sourceUrl,
    checkedOn: meta.checkedOn,
    confidence: e.confidence,
    basis: e.basis,
    ...(e.note === undefined ? {} : { note: e.note }),
  };
  await tx.insert(changeLogs).values({
    entityType: "organization",
    entityId: fill.orgId,
    field: fill.field,
    oldValue: null,
    newValue,
    actorId: meta.actorId,
  });
}

export async function pilotActorId(tx: Tx, signal: AbortSignal): Promise<string | null> {
  const actor = await firstAdminActor(tx, signal);
  return actor?.id ?? null;
}

export function orgPatch(field: PilotField, value: string | null): Partial<NewOrganization> {
  switch (field) {
    case "domain":
      return { domain: value };
    case "industry":
      return { industry: value };
    case "linkedin_url":
      return { linkedinUrl: value };
  }
}
