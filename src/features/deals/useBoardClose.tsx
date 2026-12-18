"use client";
import { useQueryClient } from "@tanstack/react-query";
import type React from "react";
import { useState } from "react";
import { toast } from "sonner";
import { BOARD_TOAST_COPY } from "@/constants/boardCard";
import { markLostAction, reopenDealAction } from "@/features/deal-workspace/actions";
import { readCsrfToken } from "@/utils/csrfCookie";
import { type BoardLostChoice, BoardLostDialog } from "./BoardLostDialog";
import { type BoardData, removeCard } from "./boardCache";
import { zoneTransition } from "./DragDropZones";
import type { BoardCard } from "./dealRepo";
import { useDealClose } from "./useDealClose";
import { BOARD_QUERY_KEY } from "./useDealMove";

interface UseBoardCloseInput {
  pipelineId: string;
  cards: BoardCard[];
  lostReasonOptions: Array<{ id: string; name: string }>;
}

export function useBoardClose(input: UseBoardCloseInput): {
  onZoneDrop: (dealId: string, zoneId: string) => void;
  dialog: React.ReactNode;
} {
  const { pipelineId, cards, lostReasonOptions } = input;
  const client = useQueryClient();
  const key = BOARD_QUERY_KEY(pipelineId);
  const { close } = useDealClose(pipelineId);
  const [lostDeal, setLostDeal] = useState<BoardCard | null>(null);
  const [pending, setPending] = useState(false);

  const refresh = (): void => void client.invalidateQueries({ queryKey: key });

  function undo(dealId: string): void {
    void reopenDealAction({ dealId }, readCsrfToken()).then((r) => {
      refresh();
      if (r.ok) toast(BOARD_TOAST_COPY.undone);
      else toast.error(BOARD_TOAST_COPY.undoFailed);
    });
  }

  function closedToast(message: string, dealId: string): void {
    toast(message, { action: { label: BOARD_TOAST_COPY.undo, onClick: () => undo(dealId) } });
  }

  function onZoneDrop(dealId: string, zoneId: string): void {
    const card = cards.find((c) => c.id === dealId);
    if (card === undefined) return;
    const status = zoneTransition(zoneId, card.status);
    if (status === "lost") {
      setLostDeal(card);
      return;
    }
    if (status !== "won") return;
    close(
      { dealId, status, expectedUpdatedAt: card.updatedAt.toISOString() },
      {
        onClosed: () => closedToast(BOARD_TOAST_COPY.won(card.title), dealId),
        onFailed: () => toast.error(BOARD_TOAST_COPY.saveFailed),
      },
    );
  }

  async function confirmLost(deal: BoardCard, choice: BoardLostChoice): Promise<void> {
    setPending(true);
    const r = await markLostAction(
      { dealId: deal.id, lostReasonId: choice.lostReasonId, lostReason: choice.lostReason },
      readCsrfToken(),
    );
    setPending(false);
    if (!r.ok) {
      toast.error(BOARD_TOAST_COPY.saveFailed);
      return;
    }
    setLostDeal(null);
    const previous = client.getQueryData<BoardData>(key);
    if (previous !== undefined) client.setQueryData(key, removeCard(previous, deal.id));
    refresh();
    closedToast(BOARD_TOAST_COPY.lost(deal.title, choice.summary), deal.id);
  }

  const dialog =
    lostDeal === null ? null : (
      <BoardLostDialog
        dealTitle={lostDeal.title}
        options={lostReasonOptions}
        pending={pending}
        onCancel={() => setLostDeal(null)}
        onConfirm={(choice) => void confirmLost(lostDeal, choice)}
      />
    );

  return { onZoneDrop, dialog };
}
