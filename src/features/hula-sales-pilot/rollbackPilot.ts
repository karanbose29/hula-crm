import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import {
  PILOT_COLUMN,
  PILOT_FIELDS,
  PILOT_PROVIDER_LABEL,
  PILOT_ROLLBACK_SOURCE,
  PILOT_SOURCE,
  type PilotField,
} from "@/constants/hulaPilot";
import type { Db } from "@/db/client";
import { changeLogs, organizations } from "@/db/schema";
import { err, ok, type Result } from "@/types/result";
import { orgPatch, type PilotLogValue } from "./pilotRepo";

export interface PilotRollbackSummary {
  runId: string;
  rollbackRunId: string;
  restored: number;
  alreadyRestored: number;
  conflicts: string[];
}

function isPilotField(field: string): field is PilotField {
  return (PILOT_FIELDS as readonly string[]).includes(field);
}

export async function rollbackPilot(
  db: Db,
  runId: string,
  signal: AbortSignal,
): Promise<Result<PilotRollbackSummary, AppError>> {
  return db.transaction(async (tx) => {
    const logs = await tx
      .select()
      .from(changeLogs)
      .where(
        and(
          eq(changeLogs.entityType, "organization"),
          sql`${changeLogs.newValue} ->> 'run' = ${runId}`,
          sql`${changeLogs.newValue} ->> 'source' = ${PILOT_SOURCE}`,
        ),
      )
      .orderBy(desc(changeLogs.createdAt));
    signal.throwIfAborted();
    if (logs.length === 0) {
      return err(
        new AppError(ERROR_IDS.HULA_PILOT_RUN_NOT_FOUND, "no pilot run with that id", { runId }),
      );
    }
    const summary: PilotRollbackSummary = {
      runId,
      rollbackRunId: randomUUID(),
      restored: 0,
      alreadyRestored: 0,
      conflicts: [],
    };
    for (const log of logs) {
      if (!isPilotField(log.field)) continue;
      const written = (log.newValue as PilotLogValue).value;
      const key = PILOT_COLUMN[log.field];
      const [org] = await tx
        .select({ id: organizations.id, current: organizations[key] })
        .from(organizations)
        .where(eq(organizations.id, log.entityId))
        .for("update");
      signal.throwIfAborted();
      const current = org?.current ?? null;
      if (org === undefined) {
        summary.conflicts.push(`company ${log.entityId} no longer exists`);
      } else if (current === null || current.trim() === "") {
        summary.alreadyRestored += 1;
      } else if (current !== written) {
        summary.conflicts.push(
          `company ${log.entityId} ${log.field} changed since the pilot; kept`,
        );
      } else {
        await tx
          .update(organizations)
          .set(orgPatch(log.field, null))
          .where(eq(organizations.id, log.entityId));
        const newValue: PilotLogValue = {
          value: null,
          providers: [PILOT_PROVIDER_LABEL],
          run: summary.rollbackRunId,
          source: PILOT_ROLLBACK_SOURCE,
        };
        await tx.insert(changeLogs).values({
          entityType: "organization",
          entityId: log.entityId,
          field: log.field,
          oldValue: written,
          newValue,
          actorId: log.actorId,
        });
        summary.restored += 1;
      }
    }
    return ok(summary);
  });
}
