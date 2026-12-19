import { and, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { persons } from "@/db/schema";
import { toVisiblePerson } from "@/features/email/linking";
import { canSee } from "@/features/permissions/canSee";
import type { AuthUser } from "@/features/permissions/types";

export async function visibleGuestIds(
  db: Db,
  owner: AuthUser,
  emails: string[],
  signal: AbortSignal,
): Promise<string[]> {
  const ids = new Set<string>();
  for (const address of emails) {
    const rows = await db
      .select()
      .from(persons)
      .where(
        and(
          isNull(persons.deletedAt),
          sql`(${persons.primaryEmail} = ${address}::citext OR EXISTS (SELECT 1 FROM jsonb_array_elements(${persons.emails}) AS pe WHERE (pe->>'value')::citext = ${address}::citext))`,
        ),
      );
    signal.throwIfAborted();
    const visible = rows.filter((r) => canSee(owner, toVisiblePerson(r)));
    const only = visible.length === 1 ? visible[0] : undefined;
    if (only !== undefined) ids.add(only.id);
  }
  return [...ids];
}
