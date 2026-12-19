import { PHONE_STEPS_COPY } from "@/constants/boardCard";
import { activityState } from "./cardIndicators";

interface StepCard {
  status?: string;
  nextActivityAt: Date | null;
}

export interface NextStepGroups<T> {
  overdue: T[];
  today: T[];
  none: T[];
}

const byDue = (a: StepCard, b: StepCard): number =>
  (a.nextActivityAt?.getTime() ?? 0) - (b.nextActivityAt?.getTime() ?? 0);

export function groupNextSteps<T extends StepCard>(cards: T[], now: Date): NextStepGroups<T> {
  const groups: NextStepGroups<T> = { overdue: [], today: [], none: [] };
  for (const card of cards) {
    if (card.status === "won" || card.status === "lost") continue;
    const state = activityState(card.nextActivityAt, now);
    if (state !== "upcoming") groups[state].push(card);
  }
  groups.overdue.sort(byDue);
  groups.today.sort(byDue);
  return groups;
}

function localDate(d: Date): string {
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
}

export function dueChoices(now: Date): Array<{ label: string; date: string }> {
  return [
    { label: PHONE_STEPS_COPY.dueToday, date: localDate(now) },
    { label: PHONE_STEPS_COPY.dueTomorrow, date: localDate(addDays(now, 1)) },
    { label: PHONE_STEPS_COPY.dueNextWeek, date: localDate(addDays(now, 7)) },
  ];
}

const STEP_TYPE_KEY = "task";

export function pickStepType(types: Array<{ id: string; key: string }>): string | null {
  return (types.find((t) => t.key === STEP_TYPE_KEY) ?? types[0])?.id ?? null;
}
