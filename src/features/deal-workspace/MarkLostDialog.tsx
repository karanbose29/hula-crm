"use client";
import type React from "react";
import { useState } from "react";
import { useDealActionError } from "@/features/deal-workspace/DealActionErrorProvider";
import { type BoardLostChoice, BoardLostDialog } from "@/features/deals/BoardLostDialog";
import { readCsrfToken } from "@/utils/csrfCookie";
import { markLostAction } from "./actions";

export interface MarkLostDialogProps {
  dealId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lostReasonOptions: Array<{ id: string; name: string }>;
  onSuccess: () => void;
}

export function MarkLostDialog(props: MarkLostDialogProps): React.ReactNode {
  const { dealId, open, onOpenChange, lostReasonOptions, onSuccess } = props;
  const reportError = useDealActionError();
  const [pending, setPending] = useState(false);

  async function submit(choice: BoardLostChoice): Promise<void> {
    setPending(true);
    const r = await markLostAction(
      { dealId, lostReasonId: choice.lostReasonId, lostReason: choice.lostReason },
      readCsrfToken(),
    );
    setPending(false);
    if (!r.ok) {
      reportError(r.error.id);
      return;
    }
    onOpenChange(false);
    onSuccess();
  }

  if (!open) return null;
  return (
    <BoardLostDialog
      options={lostReasonOptions}
      pending={pending}
      onCancel={() => onOpenChange(false)}
      onConfirm={(choice) => void submit(choice)}
    />
  );
}
