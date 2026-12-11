import { eq } from "drizzle-orm";
import { CLEANUP_KIND, CLEANUP_NAME_FIELD, CLEANUP_TITLE_FIELD } from "@/constants/cleanup";
import type { Db } from "@/db/client";
import { deals, organizations, persons } from "@/db/schema";
import { recordChange } from "@/features/collaboration/changeLog";
import { mergePersons } from "@/features/contacts/merge";
import type { ContactActor } from "@/features/contacts/personsRepo";
import { loadDealTitles, loadMergeCandidates, loadNames, type NamedRow } from "./cleanupLoad";
import { tidyContactPoints } from "./contactPointTidy";
import { cleanDealTitle } from "./dealTitle";
import { type MergePlan, planPersonMerges } from "./personMergePlan";
import { undouble } from "./undouble";

export type CleanupKind = (typeof CLEANUP_KIND)[keyof typeof CLEANUP_KIND];

export interface CleanupChange {
  kind: CleanupKind;
  id: string;
  before: string;
  after: string;
}

export interface CleanupSummary {
  mergeGroups: number;
  recordsMerged: number;
  reviewGroups: number;
  personNames: number;
  companyNames: number;
  dealTitles: number;
  repeatedContactPoints: number;
  failed: number;
}

interface Run {
  db: Db;
  actor: ContactActor;
  apply: boolean;
  signal: AbortSignal;
  changes: CleanupChange[];
  failed: number;
}

function planChanges(run: Run, plan: MergePlan, names: Map<string, string>): void {
  for (const m of plan.merges) {
    const before = [m.survivorId, ...m.mergedIds].map((id) => names.get(id) ?? "").join(" | ");
    run.changes.push({ kind: CLEANUP_KIND.merge, id: m.survivorId, before, after: m.name });
  }
  for (const ids of plan.review) {
    const name = names.get(ids[0] ?? "") ?? "";
    run.changes.push({ kind: CLEANUP_KIND.review, id: ids.join(" "), before: name, after: name });
  }
}

async function mergeAll(run: Run, plan: MergePlan): Promise<void> {
  for (const m of plan.merges) {
    for (const mergedId of m.mergedIds) {
      const args = { survivorId: m.survivorId, mergedId, fieldChoices: { name: m.name } };
      const r = await mergePersons(run.db, run.actor, args, run.signal);
      if (!r.ok) run.failed += 1;
    }
  }
}

async function fixNames(
  run: Run,
  rows: NamedRow[],
  entity: "person" | "organization",
  skip: Set<string>,
): Promise<void> {
  const table = entity === "person" ? persons : organizations;
  const kind = entity === "person" ? CLEANUP_KIND.personName : CLEANUP_KIND.companyName;
  for (const row of rows) {
    const after = undouble(row.name);
    if (skip.has(row.id) || after === "" || after === row.name.trim().replace(/\s+/g, " "))
      continue;
    run.changes.push({ kind, id: row.id, before: row.name, after });
    if (!run.apply) continue;
    await run.db.update(table).set({ name: after }).where(eq(table.id, row.id));
    const change = { entityType: entity, entityId: row.id, field: CLEANUP_NAME_FIELD };
    await recordChange(
      run.db,
      { ...change, oldValue: row.name, newValue: after, actorId: run.actor.id },
      run.signal,
    );
  }
}

async function fixDealTitles(run: Run): Promise<void> {
  for (const row of await loadDealTitles(run.db, run.signal)) {
    const after = cleanDealTitle(row);
    if (after === row.title) continue;
    run.changes.push({ kind: CLEANUP_KIND.dealTitle, id: row.id, before: row.title, after });
    if (!run.apply) continue;
    await run.db.update(deals).set({ title: after }).where(eq(deals.id, row.id));
    const change = { entityType: "deal" as const, entityId: row.id, field: CLEANUP_TITLE_FIELD };
    await recordChange(
      run.db,
      { ...change, oldValue: row.title, newValue: after, actorId: run.actor.id },
      run.signal,
    );
  }
}

function count(run: Run, kind: CleanupKind): number {
  return run.changes.filter((c) => c.kind === kind).length;
}

export async function runCleanup(
  db: Db,
  actor: ContactActor,
  opts: { apply: boolean; mergeReview?: boolean },
  signal: AbortSignal,
): Promise<{ summary: CleanupSummary; changes: CleanupChange[] }> {
  const run: Run = { db, actor, apply: opts.apply, signal, changes: [], failed: 0 };
  const candidates = await loadMergeCandidates(db, signal);
  const plan = planPersonMerges(candidates, { mergeReview: opts.mergeReview === true });
  planChanges(run, plan, new Map(candidates.map((c) => [c.id, c.name])));
  if (run.apply) await mergeAll(run, plan);
  const inMerges = new Set(plan.merges.flatMap((m) => [m.survivorId, ...m.mergedIds]));
  await fixNames(run, await loadNames(db, "persons", signal), "person", inMerges);
  await fixNames(run, await loadNames(db, "organizations", signal), "organization", new Set());
  await fixDealTitles(run);
  const tidied = await tidyContactPoints(db, run.apply ? { actorId: actor.id } : null, signal);
  for (const t of tidied) run.changes.push({ kind: CLEANUP_KIND.repeatedContactPoint, ...t });
  const summary: CleanupSummary = {
    mergeGroups: plan.merges.length,
    recordsMerged: plan.merges.reduce((n, m) => n + m.mergedIds.length, 0),
    reviewGroups: plan.review.length,
    personNames: count(run, CLEANUP_KIND.personName),
    companyNames: count(run, CLEANUP_KIND.companyName),
    dealTitles: count(run, CLEANUP_KIND.dealTitle),
    repeatedContactPoints: tidied.length,
    failed: run.failed,
  };
  return { summary, changes: run.changes };
}
