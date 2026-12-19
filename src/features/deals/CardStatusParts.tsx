import {
  CalendarClock,
  CalendarDays,
  Clock,
  type LucideIcon,
  OctagonAlert,
  TriangleAlert,
} from "lucide-react";
import type React from "react";
import { IDLE_COPY } from "@/constants/boardCard";
import { cn } from "@/lib/utils";
import type { CardAlert, CardAlertId } from "./cardAlerts";
import type { ActivityState } from "./cardIndicators";
import type { NextStepLine } from "./nextStepLine";

const NEXT_STEP_TONE: Record<ActivityState, { icon: LucideIcon; tone: string }> = {
  overdue: { icon: OctagonAlert, tone: "bg-status-error-bg text-status-error" },
  today: { icon: CalendarClock, tone: "bg-status-info-bg text-status-info" },
  upcoming: { icon: CalendarDays, tone: "bg-status-neutral-bg text-muted-foreground" },
  none: { icon: Clock, tone: "bg-status-risk-bg text-status-risk" },
};

const ALERT_TEST_ID: Record<CardAlertId, string> = {
  productTypeUnknown: "deal-card-product-type-missing",
  noValue: "deal-card-no-value",
};

const ICON = "mt-px h-3.5 w-3.5 shrink-0";

export function NextStepRow({ line }: { line: NextStepLine }): React.ReactNode {
  const { icon: Icon, tone } = NEXT_STEP_TONE[line.kind];
  return (
    <div
      data-testid="deal-card-next-step"
      data-state={line.kind}
      className={cn("flex items-start gap-1.5 rounded-md px-2 py-1 text-xs leading-4", tone)}
    >
      <Icon aria-hidden="true" className={ICON} />
      <span className="line-clamp-2 min-w-0">
        <span className="font-semibold">{line.word}</span>
        {line.text !== null && (
          <>
            {" · "}
            <span className="text-foreground">{line.text}</span>
          </>
        )}
      </span>
    </div>
  );
}

export function AlertRow({ alerts }: { alerts: CardAlert[] }): React.ReactNode {
  if (alerts.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {alerts.map((alert) => (
        <span
          key={alert.id}
          data-testid={ALERT_TEST_ID[alert.id]}
          className="inline-flex items-center gap-1 rounded bg-status-risk-bg px-1.5 py-0.5 text-xs font-medium text-status-risk"
        >
          <TriangleAlert aria-hidden="true" className="h-3 w-3 shrink-0" />
          {alert.label}
        </span>
      ))}
    </div>
  );
}

export function IdleNote({ days }: { days: number }): React.ReactNode {
  return (
    <span
      role="img"
      aria-label={IDLE_COPY.label(days)}
      className="inline-flex items-center gap-1 text-xs font-medium tabular-nums text-status-risk"
    >
      <Clock aria-hidden="true" className="h-3 w-3 shrink-0" />
      {IDLE_COPY.short(days)}
    </span>
  );
}
