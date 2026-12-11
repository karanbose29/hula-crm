import { MIN_NAME_WORDS_TO_MERGE, PHONE_MIN_DIGITS } from "@/constants/cleanup";
import { phoneKey } from "@/features/contacts/contactPoints";
import { nameKey, undouble } from "./undouble";

export interface MergeCandidate {
  id: string;
  name: string;
  emails: string[];
  phones: string[];
  orgId: string | null;
  weight: number;
  createdAt: Date;
}

export interface PlannedMerge {
  survivorId: string;
  mergedIds: string[];
  name: string;
}

export interface MergePlan {
  merges: PlannedMerge[];
  review: string[][];
}

function emailSet(p: MergeCandidate): Set<string> {
  return new Set(p.emails.map((e) => e.trim().toLowerCase()).filter((e) => e !== ""));
}

function phoneSet(p: MergeCandidate): Set<string> {
  const digits = p.phones.map((ph) => ph.replace(/\D/g, ""));
  return new Set(digits.filter((d) => d.length >= PHONE_MIN_DIGITS).map(phoneKey));
}

function disjointPair(sets: Set<string>[]): boolean {
  const filled = sets.filter((s) => s.size > 0);
  return filled.some((a, i) => filled.slice(i + 1).some((b) => ![...a].some((x) => b.has(x))));
}

function needsReview(key: string, group: MergeCandidate[]): boolean {
  return key.split(" ").length < MIN_NAME_WORDS_TO_MERGE || conflicts(group);
}

function conflicts(group: MergeCandidate[]): boolean {
  const orgs = new Set(group.map((p) => p.orgId).filter((o) => o !== null));
  return orgs.size > 1 || disjointPair(group.map(emailSet)) || disjointPair(group.map(phoneSet));
}

function rank(a: MergeCandidate, b: MergeCandidate): number {
  return (
    b.weight - a.weight ||
    Number(emailSet(b).size > 0) - Number(emailSet(a).size > 0) ||
    Number(b.orgId !== null) - Number(a.orgId !== null) ||
    a.createdAt.getTime() - b.createdAt.getTime() ||
    a.id.localeCompare(b.id)
  );
}

export function planPersonMerges(
  people: MergeCandidate[],
  opts: { mergeReview?: boolean } = {},
): MergePlan {
  const groups = new Map<string, MergeCandidate[]>();
  for (const p of people) {
    const key = nameKey(p.name);
    if (key === "") continue;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const plan: MergePlan = { merges: [], review: [] };
  for (const [key, group] of groups) {
    if (group.length < 2) continue;
    if (opts.mergeReview !== true && needsReview(key, group)) {
      plan.review.push(group.map((p) => p.id));
      continue;
    }
    const [survivor, ...rest] = [...group].sort(rank);
    if (survivor === undefined) continue;
    plan.merges.push({
      survivorId: survivor.id,
      mergedIds: rest.map((p) => p.id),
      name: undouble(survivor.name),
    });
  }
  return plan;
}
