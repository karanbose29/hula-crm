"use client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BOARD_TOAST_COPY } from "@/constants/boardCard";
import { readCsrfToken } from "@/utils/csrfCookie";
import { type BoardData, removeCard } from "./boardCache";
import type { BoardCard } from "./dealRepo";
import { movePipelineAction } from "./moveAction";
import { BOARD_QUERY_KEY } from "./useDealMove";

export interface PipelineMoveTarget {
  pipelineId: string;
  pipelineName: string;
  stageId: string;
  stageName: string;
}

export function useBoardPipelineMove(pipelineId: string): {
  moveToPipeline: (card: BoardCard, target: PipelineMoveTarget) => void;
} {
  const client = useQueryClient();
  const key = BOARD_QUERY_KEY(pipelineId);
  const refresh = (): void => void client.invalidateQueries({ queryKey: key });

  function undo(card: BoardCard, updatedAt: string): void {
    const back = {
      dealId: card.id,
      toPipelineId: pipelineId,
      toStageId: card.stageId,
      expectedUpdatedAt: updatedAt,
    };
    void movePipelineAction(back, readCsrfToken()).then((r) => {
      refresh();
      if (r.ok) toast(BOARD_TOAST_COPY.movedBack);
      else toast.error(BOARD_TOAST_COPY.undoFailed);
    });
  }

  function moveToPipeline(card: BoardCard, target: PipelineMoveTarget): void {
    const previous = client.getQueryData<BoardData>(key);
    if (previous !== undefined) client.setQueryData(key, removeCard(previous, card.id));
    const input = {
      dealId: card.id,
      toPipelineId: target.pipelineId,
      toStageId: target.stageId,
      expectedUpdatedAt: card.updatedAt.toISOString(),
    };
    void movePipelineAction(input, readCsrfToken()).then((r) => {
      if (!r.ok) {
        if (previous !== undefined) client.setQueryData(key, previous);
        toast.error(BOARD_TOAST_COPY.saveFailed);
        refresh();
        return;
      }
      toast(BOARD_TOAST_COPY.moved(card.title, target.pipelineName, target.stageName), {
        action: { label: BOARD_TOAST_COPY.undo, onClick: () => undo(card, r.deal.updatedAt) },
      });
      refresh();
    });
  }

  return { moveToPipeline };
}
