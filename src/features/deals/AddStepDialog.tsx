"use client";
import type React from "react";
import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/Input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/RadioGroup";
import { PHONE_STEPS_COPY } from "@/constants/boardCard";
import { dueChoices } from "./nextStepGroups";

const SUBJECT_ID = "add-step-subject";
const ERROR_ID = "add-step-error";

interface AddStepDialogProps {
  dealTitle: string;
  now: Date;
  pending: boolean;
  onCancel: () => void;
  onSave: (step: { subject: string; date: string }) => void;
}

export function AddStepDialog(props: AddStepDialogProps): React.ReactNode {
  const { dealTitle, now, pending, onCancel, onSave } = props;
  const choices = dueChoices(now);
  const [subject, setSubject] = useState("");
  const [date, setDate] = useState(choices[0]?.date ?? "");
  const [error, setError] = useState<string | null>(null);

  function submit(): void {
    const text = subject.trim();
    if (text === "") {
      setError(PHONE_STEPS_COPY.subjectRequired);
      return;
    }
    onSave({ subject: text, date });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{PHONE_STEPS_COPY.dialogTitle}</DialogTitle>
          <DialogDescription>{dealTitle}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={SUBJECT_ID} className="text-sm font-medium">
              {PHONE_STEPS_COPY.subjectLabel}
            </label>
            <Input
              id={SUBJECT_ID}
              value={subject}
              aria-describedby={error !== null ? ERROR_ID : undefined}
              onChange={(e) => {
                setSubject(e.target.value);
                setError(null);
              }}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{PHONE_STEPS_COPY.dueLabel}</span>
            <RadioGroup
              value={date}
              onValueChange={setDate}
              aria-label={PHONE_STEPS_COPY.dueLabel}
              className="flex flex-wrap gap-2"
            >
              {choices.map((c) => (
                <RadioGroupItem
                  key={c.date}
                  value={c.date}
                  className="min-h-11 rounded-md border px-3 text-sm data-[state=checked]:border-brand-indigo data-[state=checked]:bg-brand-indigo data-[state=checked]:text-background"
                >
                  {c.label}
                </RadioGroupItem>
              ))}
            </RadioGroup>
          </div>
          {error !== null && (
            <p id={ERROR_ID} role="alert" className="text-sm font-medium text-status-error">
              {error}
            </p>
          )}
        </div>
        <DialogFooter className="gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-11 rounded-md border px-3 text-sm hover:bg-accent"
          >
            {PHONE_STEPS_COPY.cancel}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={submit}
            className="min-h-11 rounded-md bg-brand-indigo px-3 text-sm font-medium text-background disabled:opacity-50"
          >
            {PHONE_STEPS_COPY.save}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
