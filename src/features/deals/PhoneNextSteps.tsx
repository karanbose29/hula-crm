"use client";
import type React from "react";
import { useState } from "react";
import { toast } from "sonner";
import { BOARD_TOAST_COPY, PHONE_STEPS_COPY } from "@/constants/boardCard";
import { completeActivityAction, createActivityAction } from "@/features/activities/actions";
import { composeDueAt } from "@/features/activities/activityTime";
import { readCsrfToken } from "@/utils/csrfCookie";
import { AddStepDialog } from "./AddStepDialog";
import { NextStepRow } from "./CardStatusParts";
import type { BoardCard } from "./dealRepo";
import { groupNextSteps } from "./nextStepGroups";
import { nextStepLine } from "./nextStepLine";

interface PhoneNextStepsProps {
  cards: BoardCard[];
  stageNameById: Map<string, string>;
  now: Date;
  stepTypeId: string | null;
  onChanged: () => void;
}

const ACTION = "min-h-11 flex-1 rounded-md border px-3 text-sm font-medium";

function StepItem(props: {
  card: BoardCard;
  stage: string;
  now: Date;
  canAdd: boolean;
  onDone: (card: BoardCard) => void;
  onAdd: (card: BoardCard) => void;
}): React.ReactNode {
  const { card, stage, now, canAdd, onDone, onAdd } = props;
  const sub = [card.personName, stage].filter((s) => s !== null && s !== undefined && s !== "");
  const activityId = card.nextActivityId ?? null;
  return (
    <li className="flex flex-col gap-2 rounded-md border bg-card p-3">
      <div>
        <div className="text-sm font-semibold leading-5 text-brand-indigo">{card.title}</div>
        <div className="text-xs text-muted-foreground">{sub.join(" · ")}</div>
      </div>
      <NextStepRow line={nextStepLine(card.nextActivityAt, card.nextActivityTitle ?? null, now)} />
      <div className="flex gap-2">
        {activityId !== null && (
          <button
            type="button"
            aria-label={`${PHONE_STEPS_COPY.done}: ${card.title}`}
            onClick={() => onDone(card)}
            className={`${ACTION} border-brand-indigo text-brand-indigo`}
          >
            {PHONE_STEPS_COPY.done}
          </button>
        )}
        <button
          type="button"
          disabled={!canAdd}
          aria-label={`${PHONE_STEPS_COPY.addStep}: ${card.title}`}
          onClick={() => onAdd(card)}
          className={`${ACTION} disabled:opacity-50`}
        >
          {PHONE_STEPS_COPY.addStep}
        </button>
      </div>
    </li>
  );
}

export function PhoneNextSteps(props: PhoneNextStepsProps): React.ReactNode {
  const { cards, stageNameById, now, stepTypeId, onChanged } = props;
  const [adding, setAdding] = useState<BoardCard | null>(null);
  const [pending, setPending] = useState(false);
  const groups = groupNextSteps(cards, now);
  const sections = [
    { key: "overdue", title: PHONE_STEPS_COPY.overdue, items: groups.overdue },
    { key: "today", title: PHONE_STEPS_COPY.today, items: groups.today },
    { key: "none", title: PHONE_STEPS_COPY.none, items: groups.none },
  ].filter((s) => s.items.length > 0);

  function setDone(id: string, done: boolean): Promise<boolean> {
    return completeActivityAction({ id, done }, readCsrfToken()).then((r) => {
      onChanged();
      return r.ok;
    });
  }

  function onDone(card: BoardCard): void {
    const id = card.nextActivityId;
    if (id === null || id === undefined) return;
    void setDone(id, true).then((ok) => {
      if (!ok) {
        toast.error(BOARD_TOAST_COPY.saveFailed);
        return;
      }
      toast(PHONE_STEPS_COPY.doneToast(card.title), {
        action: { label: BOARD_TOAST_COPY.undo, onClick: () => void setDone(id, false) },
      });
    });
  }

  async function save(card: BoardCard, step: { subject: string; date: string }): Promise<void> {
    if (stepTypeId === null) return;
    setPending(true);
    const due = composeDueAt(step.date, "");
    const r = await createActivityAction(
      {
        typeId: stepTypeId,
        subject: step.subject,
        dueAt: due.iso,
        allDay: due.allDay,
        dealId: card.id,
      },
      readCsrfToken(),
    );
    setPending(false);
    if (!r.ok) {
      toast.error(BOARD_TOAST_COPY.saveFailed);
      return;
    }
    setAdding(null);
    onChanged();
    toast(PHONE_STEPS_COPY.addedToast(card.title));
  }

  return (
    <div className="flex flex-col gap-4 p-3">
      <h1 className="text-display font-semibold leading-tight text-foreground">
        {PHONE_STEPS_COPY.title}
      </h1>
      {sections.length === 0 && (
        <p className="text-sm text-muted-foreground">{PHONE_STEPS_COPY.empty}</p>
      )}
      {sections.map((s) => (
        <section
          key={s.key}
          aria-label={`${s.title}, ${String(s.items.length)}`}
          className="flex flex-col gap-2"
        >
          <h2 className="text-sm font-semibold text-foreground">
            {s.title} <span className="font-normal text-muted-foreground">{s.items.length}</span>
          </h2>
          <ul className="flex flex-col gap-2">
            {s.items.map((card) => (
              <StepItem
                key={card.id}
                card={card}
                stage={stageNameById.get(card.stageId) ?? ""}
                now={now}
                canAdd={stepTypeId !== null}
                onDone={onDone}
                onAdd={setAdding}
              />
            ))}
          </ul>
        </section>
      ))}
      {adding !== null && (
        <AddStepDialog
          dealTitle={adding.title}
          now={now}
          pending={pending}
          onCancel={() => setAdding(null)}
          onSave={(step) => void save(adding, step)}
        />
      )}
    </div>
  );
}
