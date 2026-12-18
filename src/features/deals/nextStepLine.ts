import { NEXT_STEP_COPY } from "@/constants/boardCard";
import { type ActivityState, activityDayDelta, activityState } from "./cardIndicators";

export interface NextStepLine {
  kind: ActivityState;
  word: string;
  text: string | null;
}

const UPCOMING_DATE = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

export function nextStepLine(
  nextActivityAt: Date | null,
  title: string | null,
  now: Date,
): NextStepLine {
  const kind = activityState(nextActivityAt, now);
  if (nextActivityAt === null) return { kind, word: NEXT_STEP_COPY.none, text: null };
  const text = title ?? NEXT_STEP_COPY.untitled;
  if (kind === "today") return { kind, word: NEXT_STEP_COPY.today, text };
  if (kind === "overdue") {
    return { kind, word: NEXT_STEP_COPY.overdue(-activityDayDelta(nextActivityAt, now)), text };
  }
  return { kind, word: UPCOMING_DATE.format(nextActivityAt).replace(",", ""), text };
}
