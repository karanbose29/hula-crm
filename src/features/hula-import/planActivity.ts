import { isTruthy, parseDateOnly, parseTimestamp, textOrNull } from "./parseValues";
import type { PlanState } from "./planShared";
import type { PlannedActivity, PlannedNote } from "./planTypes";
import type { Row } from "./readCanonical";

const PARENT_KINDS = ["deal", "person", "organization"] as const;

function noteParent(state: PlanState, r: Row): Pick<PlannedNote, "entityType" | "entityId"> | null {
  const cid = r.parent_canonical_id ?? "";
  const declared = PARENT_KINDS.find((k) => k === r.parent_type);
  for (const kind of declared === undefined ? PARENT_KINDS : [declared]) {
    const id = state.link(kind, cid);
    if (id !== null) return { entityType: kind, entityId: id };
  }
  return null;
}

export function planNotes(state: PlanState, rows: Row[]): PlannedNote[] {
  const out: PlannedNote[] = [];
  for (const r of rows) {
    const cid = r.canonical_id ?? "";
    const body = textOrNull(r.body);
    const parent = noteParent(state, r);
    if (parent === null) {
      state.skip("notesWithoutParent");
      continue;
    }
    if (body === null) {
      state.skip("emptyNotes");
      continue;
    }
    if (!state.isNew("note", cid)) continue;
    out.push({
      id: state.assign("note", cid),
      cid,
      ...parent,
      body,
      authorId: state.owner(r.author_source),
      createdAt: parseTimestamp(r.created_at),
    });
  }
  return out;
}

export function planActivities(state: PlanState, rows: Row[]): PlannedActivity[] {
  const out: PlannedActivity[] = [];
  for (const r of rows) {
    const cid = r.canonical_id ?? "";
    if (!state.isNew("activity", cid)) continue;
    const due = parseDateOnly(r.due_date);
    const createdAt = parseTimestamp(r.created_at);
    const done = isTruthy(r.done);
    out.push({
      id: state.assign("activity", cid),
      cid,
      typeName: textOrNull(r.type) ?? "Task",
      subject: textOrNull(r.subject) ?? "(no subject)",
      dueAt: due === null ? null : new Date(`${due}T00:00:00Z`),
      allDay: due !== null,
      done,
      doneAt: done ? (parseTimestamp(r.done_at) ?? createdAt) : null,
      priority: textOrNull(r.priority),
      note: textOrNull(r.description),
      ownerId: state.owner(r.owner_source),
      dealId: state.link("deal", r.deal_canonical_id),
      personId: state.link("person", r.person_canonical_id),
      orgId: state.link("organization", r.org_canonical_id),
      createdAt,
    });
  }
  return out;
}
