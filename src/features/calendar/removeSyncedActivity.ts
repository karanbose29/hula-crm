import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { activities } from "@/db/schema";
import { recomputeDealActivityDates } from "@/features/activities/nextActivity";

export async function removeSyncedActivity(
  db: Db,
  activityId: string,
  calendarOwnerId: string,
  signal: AbortSignal,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(activities)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(activities.id, activityId),
          eq(activities.ownerId, calendarOwnerId),
          isNull(activities.deletedAt),
        ),
      )
      .returning({ dealId: activities.dealId });
    signal.throwIfAborted();
    if (row === undefined) return false;
    if (row.dealId !== null) await recomputeDealActivityDates(tx, row.dealId, signal);
    return true;
  });
}
