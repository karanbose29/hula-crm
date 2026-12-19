import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { BOARD_EVENT, dealMovedChannel } from "@/constants/boardChannels";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { deals } from "@/db/schema/deals";
import { pipelines } from "@/db/schema/pipelines";
import { stages } from "@/db/schema/stages";
import { recordChange } from "@/features/collaboration/changeLog";
import type { PermSetUser } from "@/features/permissions/effective";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { publishBoardEvent } from "@/server/realtime/events";
import { err, ok, type Result } from "@/types/result";
import { midpoint } from "./boardPosition";
import { loadEditableDeal } from "./dealAuth";
import { type DealPipelineMoveInput, dealPipelineMoveInput } from "./schemas";

type Deal = typeof deals.$inferSelect;

async function checkTarget(
  db: DbOrTx,
  session: PermSetUser,
  deal: Deal,
  input: DealPipelineMoveInput,
): Promise<Result<true, AppError>> {
  const ctx = { dealId: deal.id, pipelineId: input.toPipelineId, stageId: input.toStageId };
  if (input.toPipelineId === deal.pipelineId) {
    return err(new AppError(ERROR_IDS.DEAL_PIPELINE_SAME, "Deal is already in this pipeline", ctx));
  }
  const [source] = await db
    .select({ recordType: pipelines.recordType })
    .from(pipelines)
    .where(eq(pipelines.id, deal.pipelineId));
  const [target] = await db
    .select({
      recordType: pipelines.recordType,
      isArchived: pipelines.isArchived,
      visibilityGroupId: pipelines.visibilityGroupId,
    })
    .from(pipelines)
    .where(eq(pipelines.id, input.toPipelineId));
  if (target === undefined || target.isArchived) {
    return err(new AppError(ERROR_IDS.DEAL_STAGE_MISMATCH, "Target pipeline unavailable", ctx));
  }
  if (target.recordType !== source?.recordType) {
    return err(
      new AppError(
        ERROR_IDS.DEAL_PIPELINE_RECORD_TYPE_MISMATCH,
        "Pipeline record types differ",
        ctx,
      ),
    );
  }
  const groupId = target.visibilityGroupId;
  if (groupId !== null && session.type !== "admin" && !session.groupIds.has(groupId)) {
    return err(new AppError(ERROR_IDS.PERM_DENIED, "Target pipeline not visible to actor", ctx));
  }
  const [stage] = await db
    .select({ id: stages.id })
    .from(stages)
    .where(and(eq(stages.id, input.toStageId), eq(stages.pipelineId, input.toPipelineId)));
  if (stage === undefined) {
    return err(new AppError(ERROR_IDS.DEAL_STAGE_MISMATCH, "Stage is not in the pipeline", ctx));
  }
  return ok(true);
}

export async function moveDealToPipeline(
  db: DbOrTx,
  session: PermSetUser,
  raw: unknown,
  signal: AbortSignal,
): Promise<Result<Deal, AppError>> {
  const input = dealPipelineMoveInput.parse(raw);
  signal.throwIfAborted();

  const editable = await loadEditableDeal(db, session, input.dealId, signal);
  if (editable.ok === false) return editable;
  const { deal } = editable.value;

  const target = await checkTarget(db, session, deal, input);
  if (target.ok === false) return target;
  signal.throwIfAborted();

  return db.transaction(async (tx) => {
    const [bottom] = await tx
      .select({ pos: deals.boardPosition })
      .from(deals)
      .where(and(eq(deals.stageId, input.toStageId), isNull(deals.deletedAt)))
      .orderBy(desc(deals.boardPosition))
      .limit(1);
    const now = new Date();
    const [row] = await tx
      .update(deals)
      .set({
        pipelineId: input.toPipelineId,
        stageId: input.toStageId,
        boardPosition: midpoint(bottom?.pos ?? null, null),
        stageEnteredAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(deals.id, input.dealId),
          sql`date_trunc('milliseconds', ${deals.updatedAt}) = ${input.expectedUpdatedAt}::timestamptz`,
        ),
      )
      .returning();
    if (row === undefined) {
      return err(
        new AppError(ERROR_IDS.DEAL_PRECONDITION, "Deal was modified by a concurrent request", {
          dealId: input.dealId,
        }),
      );
    }
    signal.throwIfAborted();

    const change = { entityType: "deal" as const, entityId: row.id, actorId: session.id };
    await recordChange(
      tx,
      { ...change, field: "pipelineId", oldValue: deal.pipelineId, newValue: row.pipelineId },
      signal,
    );
    await recordChange(
      tx,
      { ...change, field: "stageId", oldValue: deal.stageId, newValue: row.stageId },
      signal,
    );
    const data = { dealId: row.id, pipelineId: row.pipelineId, stageId: row.stageId };
    await publishBoardEvent(
      tx,
      {
        channel: dealMovedChannel(deal.pipelineId),
        type: BOARD_EVENT.dealUpdated,
        actorId: session.id,
        data,
      },
      signal,
    );
    await publishBoardEvent(
      tx,
      {
        channel: dealMovedChannel(row.pipelineId),
        type: BOARD_EVENT.dealCreated,
        actorId: session.id,
        data,
      },
      signal,
    );
    return ok(row);
  });
}
