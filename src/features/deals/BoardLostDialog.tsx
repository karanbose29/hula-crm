"use client";
import type React from "react";
import { useState } from "react";
import { Combobox } from "@/components/ui/Combobox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/Textarea";
import { LOST_FORM_COPY } from "@/constants/boardCard";
import { isOtherReason, lostFormError } from "./boardLostForm";

const COMMENT_ID = "board-lost-comment";
const ERROR_ID = "board-lost-error";

export interface BoardLostChoice {
  lostReasonId: string | null;
  lostReason: string | null;
  summary: string;
}

interface BoardLostDialogProps {
  dealTitle?: string;
  options: Array<{ id: string; name: string }>;
  pending: boolean;
  onCancel: () => void;
  onConfirm: (choice: BoardLostChoice) => void;
}

function commentLabel(hasPresets: boolean, other: boolean): string {
  if (!hasPresets) return LOST_FORM_COPY.noPresetLabel;
  return other ? LOST_FORM_COPY.commentRequiredLabel : LOST_FORM_COPY.commentLabel;
}

export function BoardLostDialog(props: BoardLostDialogProps): React.ReactNode {
  const { dealTitle, options, pending, onCancel, onConfirm } = props;
  const [reasonId, setReasonId] = useState("");
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const hasPresets = options.length > 0;
  const other = isOtherReason({ reasonId, comment, options });

  function submit(): void {
    const problem = lostFormError({ reasonId, comment, options });
    setError(problem);
    if (problem !== null) return;
    const text = comment.trim();
    const preset = options.find((o) => o.id === reasonId)?.name;
    onConfirm({
      lostReasonId: reasonId === "" ? null : reasonId,
      lostReason: text === "" ? null : text,
      summary: preset !== undefined && !other ? preset : text,
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent
        className="max-w-md"
        {...(dealTitle === undefined ? { "aria-describedby": undefined } : {})}
      >
        <DialogHeader>
          <DialogTitle>{LOST_FORM_COPY.title}</DialogTitle>
          {dealTitle !== undefined && <DialogDescription>{dealTitle}</DialogDescription>}
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {hasPresets && (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{LOST_FORM_COPY.reasonLabel}</span>
              <Combobox
                ariaLabel={LOST_FORM_COPY.reasonLabel}
                value={reasonId}
                onChange={(v) => {
                  setReasonId(v);
                  setError(null);
                }}
                placeholder={LOST_FORM_COPY.reasonPlaceholder}
                options={options.map((r) => ({ value: r.id, label: r.name }))}
              />
            </div>
          )}
          {(!hasPresets || reasonId !== "") && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={COMMENT_ID} className="text-sm font-medium">
                {commentLabel(hasPresets, other)}
              </label>
              <Textarea
                id={COMMENT_ID}
                value={comment}
                aria-describedby={error !== null ? ERROR_ID : undefined}
                onChange={(e) => setComment(e.target.value)}
              />
            </div>
          )}
          {error !== null && (
            <p id={ERROR_ID} role="alert" className="text-sm font-medium text-status-error">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border px-3 py-1.5 text-sm hover:bg-accent"
          >
            {LOST_FORM_COPY.cancel}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={submit}
            className="rounded-md bg-status-error px-3 py-1.5 text-sm font-medium text-background hover:opacity-90 disabled:opacity-50"
          >
            {LOST_FORM_COPY.confirm}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
