import { AppError, ERROR_IDS } from "@/constants/errorIds";
import * as s from "@/db/schema";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { type EntityKey, IMPORT_SOURCE_KEY, type ImportPlan } from "./planTypes";
import type { PipelineIds } from "./writeCatalog";

const CHUNK = 500;

async function inChunks<T>(
  rows: T[],
  signal: AbortSignal,
  write: (chunk: T[]) => Promise<unknown>,
): Promise<void> {
  for (let i = 0; i < rows.length; i += CHUNK) {
    signal.throwIfAborted();
    await write(rows.slice(i, i + CHUNK));
  }
}

const when = (d: Date | null) => (d === null ? {} : { createdAt: d });

export interface WriteRefs {
  batchId: string;
  pipelines: Map<string, PipelineIds>;
  labelIds: Record<"organization" | "person" | "deal", Map<string, string>>;
  activityTypeIds: Map<string, string>;
}

function labelJoins(
  rows: { id: string; labels: string[] }[],
  ids: Map<string, string>,
): { entityId: string; labelId: string }[] {
  return rows.flatMap((r) =>
    r.labels.flatMap((name) => {
      const labelId = ids.get(name);
      return labelId === undefined ? [] : [{ entityId: r.id, labelId }];
    }),
  );
}

function placement(
  refs: WriteRefs,
  key: string,
  stageName: string,
): { pipelineId: string; stageId: string } {
  const p = refs.pipelines.get(key);
  const stageId = p?.stageIds.get(stageName);
  if (p === undefined || stageId === undefined) {
    throw new AppError(ERROR_IDS.DB_INVARIANT, "planned deal stage was not created", { key });
  }
  return { pipelineId: p.pipelineId, stageId };
}

export async function writeRows(
  tx: DbOrTx,
  plan: ImportPlan,
  refs: WriteRefs,
  signal: AbortSignal,
): Promise<void> {
  const base = { visibilityLevel: "all" as const };
  await inChunks(plan.organizations, signal, (c) =>
    tx.insert(s.organizations).values(
      c.map((o) => ({
        id: o.id,
        name: o.name,
        domain: o.domain,
        address: o.address,
        labels: o.labels,
        recordType: o.recordType,
        ownerId: o.ownerId,
        customFields: o.customFields,
        ...base,
        ...when(o.createdAt),
      })),
    ),
  );
  await inChunks(plan.persons, signal, (c) =>
    tx.insert(s.persons).values(
      c.map((p) => ({
        id: p.id,
        name: p.name,
        firstName: p.firstName,
        lastName: p.lastName,
        primaryEmail: p.primaryEmail,
        emails: p.emails,
        phones: p.phones,
        orgId: p.orgId,
        labels: p.labels,
        recordType: p.recordType,
        ownerId: p.ownerId,
        customFields: p.customFields,
        ...base,
        ...when(p.createdAt),
      })),
    ),
  );
  await inChunks(
    plan.persons.flatMap((p) => p.phonesE164.map((x) => ({ personId: p.id, ...x }))),
    signal,
    (c) => tx.insert(s.personPhoneIndex).values(c).onConflictDoNothing(),
  );
  await inChunks(plan.deals, signal, (c) =>
    tx.insert(s.deals).values(
      c.map((d) => ({
        id: d.id,
        title: d.title,
        status: d.status,
        value: d.value,
        legacyCurrencyValue: d.legacyCurrencyValue,
        expectedCloseDate: d.expectedCloseDate,
        labels: d.labels,
        sourceChannel: d.sourceChannel,
        lostReason: d.lostReason,
        wonTime: d.wonTime,
        lostTime: d.lostTime,
        ...placement(refs, d.pipelineKey, d.stageName),
        personId: d.personId,
        orgId: d.orgId,
        ownerId: d.ownerId,
        customFields: d.customFields,
        ...base,
        ...when(d.createdAt),
        ...(d.createdAt === null ? {} : { stageEnteredAt: d.createdAt }),
      })),
    ),
  );
  await inChunks(labelJoins(plan.organizations, refs.labelIds.organization), signal, (c) =>
    tx
      .insert(s.orgLabels)
      .values(c.map((j) => ({ orgId: j.entityId, labelId: j.labelId })))
      .onConflictDoNothing(),
  );
  await inChunks(labelJoins(plan.persons, refs.labelIds.person), signal, (c) =>
    tx
      .insert(s.personLabels)
      .values(c.map((j) => ({ personId: j.entityId, labelId: j.labelId })))
      .onConflictDoNothing(),
  );
  await inChunks(labelJoins(plan.deals, refs.labelIds.deal), signal, (c) =>
    tx
      .insert(s.dealLabels)
      .values(c.map((j) => ({ dealId: j.entityId, labelId: j.labelId })))
      .onConflictDoNothing(),
  );
  await inChunks(plan.notes, signal, (c) =>
    tx.insert(s.notes).values(
      c.map((n) => ({
        id: n.id,
        entityType: n.entityType,
        entityId: n.entityId,
        body: n.body,
        authorId: n.authorId,
        ...when(n.createdAt),
      })),
    ),
  );
  await inChunks(plan.activities, signal, (c) =>
    tx.insert(s.activities).values(
      c.map((a) => ({
        id: a.id,
        typeId: refs.activityTypeIds.get(a.typeName) ?? "",
        subject: a.subject,
        dueAt: a.dueAt,
        allDay: a.allDay,
        done: a.done,
        doneAt: a.doneAt,
        priority: a.priority,
        note: a.note,
        ownerId: a.ownerId,
        assigneeId: a.ownerId,
        dealId: a.dealId,
        personId: a.personId,
        orgId: a.orgId,
        ...when(a.createdAt),
      })),
    ),
  );
  await inChunks(plan.stageHistory, signal, (c) =>
    tx.insert(s.changeLogs).values(
      c.map((h) => ({
        id: h.id,
        entityType: "deal",
        entityId: h.dealId,
        field: "stage",
        oldValue: null,
        newValue: h.stage,
        ...when(h.at),
      })),
    ),
  );
  await writeExternalIds(tx, plan, refs.batchId, signal);
}

async function writeExternalIds(
  tx: DbOrTx,
  plan: ImportPlan,
  batchId: string,
  signal: AbortSignal,
): Promise<void> {
  const rows: { entity: EntityKey; cid: string; id: string }[] = [
    ...plan.organizations.map((r) => ({ entity: "organization" as const, cid: r.cid, id: r.id })),
    ...plan.persons.map((r) => ({ entity: "person" as const, cid: r.cid, id: r.id })),
    ...plan.deals.map((r) => ({ entity: "deal" as const, cid: r.cid, id: r.id })),
    ...plan.notes.map((r) => ({ entity: "note" as const, cid: r.cid, id: r.id })),
    ...plan.activities.map((r) => ({ entity: "activity" as const, cid: r.cid, id: r.id })),
    ...plan.stageHistory.map((r) => ({ entity: "stage_history" as const, cid: r.cid, id: r.id })),
  ];
  await inChunks(rows, signal, (c) =>
    tx.insert(s.importExternalIds).values(
      c.map((r) => ({
        source: IMPORT_SOURCE_KEY,
        entity: r.entity,
        externalId: r.cid,
        localId: r.id,
        batchId,
      })),
    ),
  );
}
