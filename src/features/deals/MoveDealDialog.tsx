"use client";
import type React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MOVE_DIALOG_COPY } from "@/constants/boardCard";
import { cn } from "@/lib/utils";

interface PipelineOption {
  id: string;
  name: string;
  stages: Array<{ id: string; name: string }>;
}

interface MoveDealDialogProps {
  dealTitle: string;
  currentPipelineId: string;
  currentStageId: string;
  pipelines: PipelineOption[];
  onPick: (pipelineId: string, stageId: string) => void;
  onClose: () => void;
}

function PipelineRow(props: {
  pipeline: PipelineOption;
  current: boolean;
  currentStageId: string;
  onPick: (pipelineId: string, stageId: string) => void;
}): React.ReactNode {
  const { pipeline, current, currentStageId, onPick } = props;
  const total = pipeline.stages.length;
  return (
    <fieldset
      aria-label={current ? MOVE_DIALOG_COPY.currentPipelineGroup(pipeline.name) : pipeline.name}
      className={cn("flex min-w-0 flex-col gap-2 rounded-md border p-3", current && "bg-muted/40")}
    >
      <h3 className="flex items-baseline justify-between gap-2 text-sm font-semibold text-brand-indigo">
        {pipeline.name}
        <span className="text-xs font-normal text-muted-foreground">
          {current ? MOVE_DIALOG_COPY.currentPipeline : MOVE_DIALOG_COPY.stageCount(total)}
        </span>
      </h3>
      <ol className="flex flex-wrap gap-1">
        {pipeline.stages.map((s, i) => {
          const here = current && s.id === currentStageId;
          return (
            <li key={s.id} className="flex flex-auto">
              <button
                type="button"
                disabled={here}
                aria-current={here ? "step" : undefined}
                aria-label={MOVE_DIALOG_COPY.stageLabel(s.name, i, total, here)}
                onClick={() => onPick(pipeline.id, s.id)}
                className={cn(
                  "min-h-9 w-full rounded-md border px-2.5 py-1 text-center text-sm transition-colors duration-[120ms]",
                  here
                    ? "border-brand-indigo bg-brand-indigo font-semibold text-background"
                    : "bg-card hover:border-brand-indigo hover:bg-status-info-bg",
                )}
              >
                {s.name}
              </button>
            </li>
          );
        })}
      </ol>
    </fieldset>
  );
}

export function MoveDealDialog(props: MoveDealDialogProps): React.ReactNode {
  const { dealTitle, currentPipelineId, currentStageId, pipelines, onPick, onClose } = props;
  const current = pipelines.filter((p) => p.id === currentPipelineId);
  const others = pipelines.filter((p) => p.id !== currentPipelineId);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{MOVE_DIALOG_COPY.title}</DialogTitle>
          <DialogDescription>{dealTitle}</DialogDescription>
        </DialogHeader>
        <div className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
          {current.map((p) => (
            <PipelineRow
              key={p.id}
              pipeline={p}
              current
              currentStageId={currentStageId}
              onPick={onPick}
            />
          ))}
          {others.length > 0 && (
            <p className="mt-1 text-xs font-medium text-muted-foreground">
              {MOVE_DIALOG_COPY.otherPipelines}
            </p>
          )}
          {others.map((p) => (
            <PipelineRow
              key={p.id}
              pipeline={p}
              current={false}
              currentStageId={currentStageId}
              onPick={onPick}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="self-end rounded-md border px-3 py-1.5 text-sm hover:bg-accent"
        >
          {MOVE_DIALOG_COPY.cancel}
        </button>
      </DialogContent>
    </Dialog>
  );
}
