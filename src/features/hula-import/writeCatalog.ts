import { and, eq, inArray, max } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { LABEL_COLORS } from "@/constants/labelColors";
import { activityTypes, customFieldDefs, labels, pipelines, stages } from "@/db/schema";
import { slugify } from "@/features/custom-fields/defsRepo";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import type { PlannedPipeline } from "./planTypes";

type LabelTarget = "organization" | "person" | "deal";

function inserted<T>(rows: T[], what: string): T {
  const [row] = rows;
  if (row === undefined)
    throw new AppError(ERROR_IDS.DB_INVARIANT, `${what} insert returned no row`, {});
  return row;
}

export async function ensureCustomFields(
  tx: DbOrTx,
  target: LabelTarget,
  names: string[],
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const existing = new Set(
    (
      await tx
        .select({ key: customFieldDefs.key })
        .from(customFieldDefs)
        .where(eq(customFieldDefs.targetEntity, target))
    ).map((r) => r.key),
  );
  for (const [i, name] of names.entries()) {
    const key = slugify(name);
    if (key === "" || existing.has(key)) continue;
    await tx
      .insert(customFieldDefs)
      .values({ targetEntity: target, type: "text", name, key, order: 1000 + i });
    existing.add(key);
  }
  signal.throwIfAborted();
}

export async function ensureLabels(
  tx: DbOrTx,
  target: LabelTarget,
  names: Set<string>,
  signal: AbortSignal,
): Promise<Map<string, string>> {
  signal.throwIfAborted();
  const byName = new Map<string, string>();
  if (names.size === 0) return byName;
  const found = await tx
    .select({ id: labels.id, name: labels.name })
    .from(labels)
    .where(and(eq(labels.target, target), inArray(labels.name, [...names])));
  for (const row of found) byName.set(row.name, row.id);
  let i = found.length;
  for (const name of names) {
    if (byName.has(name)) continue;
    const color = LABEL_COLORS[i % LABEL_COLORS.length] ?? "gray";
    const row = inserted(
      await tx
        .insert(labels)
        .values({ target, name, color, order: i })
        .returning({ id: labels.id }),
      "label",
    );
    byName.set(name, row.id);
    i += 1;
  }
  signal.throwIfAborted();
  return byName;
}

export interface PipelineIds {
  pipelineId: string;
  stageIds: Map<string, string>;
}

export async function ensurePipelines(
  tx: DbOrTx,
  planned: PlannedPipeline[],
  signal: AbortSignal,
): Promise<Map<string, PipelineIds>> {
  const out = new Map<string, PipelineIds>();
  const [top] = await tx.select({ order: max(pipelines.order) }).from(pipelines);
  let order = (top?.order ?? 0) + 1;
  for (const p of planned) {
    signal.throwIfAborted();
    const [found] = await tx
      .select({ id: pipelines.id })
      .from(pipelines)
      .where(and(eq(pipelines.name, p.name), eq(pipelines.recordType, p.recordType)));
    const pipelineId =
      found?.id ??
      inserted(
        await tx
          .insert(pipelines)
          .values({ name: p.name, recordType: p.recordType, order: order++ })
          .returning({ id: pipelines.id }),
        "pipeline",
      ).id;
    const stageIds = new Map<string, string>();
    for (const row of await tx
      .select({ id: stages.id, name: stages.name, order: stages.order })
      .from(stages)
      .where(eq(stages.pipelineId, pipelineId))) {
      stageIds.set(row.name, row.id);
    }
    let stageOrder = stageIds.size;
    for (const name of p.stages) {
      if (stageIds.has(name)) continue;
      const row = inserted(
        await tx
          .insert(stages)
          .values({ pipelineId, name, order: stageOrder++ })
          .returning({ id: stages.id }),
        "stage",
      );
      stageIds.set(name, row.id);
    }
    out.set(p.key, { pipelineId, stageIds });
  }
  return out;
}

export async function ensureActivityTypes(
  tx: DbOrTx,
  names: Set<string>,
  signal: AbortSignal,
): Promise<Map<string, string>> {
  signal.throwIfAborted();
  const all = await tx
    .select({ id: activityTypes.id, key: activityTypes.key, name: activityTypes.name })
    .from(activityTypes);
  const byName = new Map<string, string>();
  let order = all.length;
  for (const name of names) {
    const key = slugify(name) || "task";
    const match = all.find((t) => t.key === key || t.name.toLowerCase() === name.toLowerCase());
    if (match !== undefined) {
      byName.set(name, match.id);
      continue;
    }
    const row = inserted(
      await tx
        .insert(activityTypes)
        .values({ key, name, order: order++ })
        .returning({ id: activityTypes.id, key: activityTypes.key, name: activityTypes.name }),
      "activity type",
    );
    all.push(row);
    byName.set(name, row.id);
  }
  return byName;
}
