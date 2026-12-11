import { eq, isNull } from "drizzle-orm";
import { CLEANUP_EMAILS_FIELD, CLEANUP_PHONES_FIELD } from "@/constants/cleanup";
import type { Db } from "@/db/client";
import { persons } from "@/db/schema";
import { recordChange } from "@/features/collaboration/changeLog";
import { combineEmails, combinePhones } from "@/features/contacts/contactPoints";
import { derivePrimaryEmail } from "@/features/contacts/primaryEmail";
import type { ContactPoint } from "@/types/contactPoint";

export interface TidiedPerson {
  id: string;
  before: string;
  after: string;
}

type Stored = Omit<ContactPoint, "primary"> & { primary?: boolean };

function listed(points: Stored[]): string {
  return points.map((p) => p.value).join(" | ");
}

function sameValues(a: Stored[], b: Stored[]): boolean {
  return listed(a) === listed(b);
}

export async function tidyContactPoints(
  db: Db,
  apply: { actorId: string } | null,
  signal: AbortSignal,
): Promise<TidiedPerson[]> {
  const rows = await db
    .select({ id: persons.id, emails: persons.emails, phones: persons.phones })
    .from(persons)
    .where(isNull(persons.deletedAt));
  signal.throwIfAborted();
  const tidied: TidiedPerson[] = [];
  for (const row of rows) {
    const emails = combineEmails(row.emails);
    const phones = combinePhones(row.phones);
    if (sameValues(emails, row.emails) && sameValues(phones, row.phones)) continue;
    const before = listed([...row.emails, ...row.phones]);
    tidied.push({ id: row.id, before, after: listed([...emails, ...phones]) });
    if (apply === null) continue;
    await db
      .update(persons)
      .set({ emails, phones, primaryEmail: derivePrimaryEmail(emails) })
      .where(eq(persons.id, row.id));
    const base = { entityType: "person" as const, entityId: row.id, actorId: apply.actorId };
    if (!sameValues(emails, row.emails)) {
      const change = { field: CLEANUP_EMAILS_FIELD, oldValue: row.emails, newValue: emails };
      await recordChange(db, { ...base, ...change }, signal);
    }
    if (!sameValues(phones, row.phones)) {
      const change = { field: CLEANUP_PHONES_FIELD, oldValue: row.phones, newValue: phones };
      await recordChange(db, { ...base, ...change }, signal);
    }
  }
  return tidied;
}
