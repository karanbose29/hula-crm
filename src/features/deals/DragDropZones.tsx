"use client";
import { useDroppable } from "@dnd-kit/core";
import { ArrowRightLeft, CircleCheck, type LucideIcon, OctagonX } from "lucide-react";
import type React from "react";
import type { DealStatus } from "@/constants/dealStatus";
import { cn } from "@/lib/utils";

export const DROP_ZONES: ReadonlyArray<{
  id: string;
  label: string;
  tone: string;
  over: string;
  icon: LucideIcon;
}> = [
  {
    id: "deal-zone-lost",
    label: "Lost",
    tone: "text-status-error",
    over: "bg-status-error-bg border-status-error",
    icon: OctagonX,
  },
  {
    id: "deal-zone-won",
    label: "Won",
    tone: "text-success",
    over: "bg-success/10 border-success",
    icon: CircleCheck,
  },
  {
    id: "deal-zone-move",
    label: "Move",
    tone: "text-brand-indigo",
    over: "bg-status-info-bg border-brand-indigo",
    icon: ArrowRightLeft,
  },
];

export function zoneToStatus(zoneId: string): "won" | "lost" | null {
  if (zoneId === "deal-zone-won") return "won";
  if (zoneId === "deal-zone-lost") return "lost";
  return null;
}

export function zoneTransition(
  zoneId: string,
  currentStatus: DealStatus | undefined,
): "won" | "lost" | null {
  const target = zoneToStatus(zoneId);
  return target === currentStatus ? null : target;
}

function Zone({ zone }: { zone: (typeof DROP_ZONES)[number] }): React.ReactNode {
  const { setNodeRef, isOver } = useDroppable({ id: zone.id });
  const Icon = zone.icon;
  return (
    <div
      ref={setNodeRef}
      data-drop-zone={zone.id}
      className={cn(
        "flex min-h-14 flex-1 items-center justify-center gap-2 rounded-md border-2 border-dashed text-sm font-semibold transition-colors duration-[120ms] ease-[cubic-bezier(0.2,0,0,1)]",
        zone.tone,
        isOver ? cn("border-solid", zone.over) : "border-border bg-card",
      )}
    >
      <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
      {zone.label}
    </div>
  );
}

export function DragDropZones({ active }: { active: boolean }): React.ReactNode {
  if (!active) return null;
  return (
    <section
      aria-label="Deal drop actions"
      className="fixed inset-x-0 bottom-0 z-40 flex gap-3 border-t bg-background/95 px-4 py-3 shadow-[0_-4px_12px_rgba(18,21,36,0.06)] backdrop-blur"
    >
      {DROP_ZONES.map((z) => (
        <Zone key={z.id} zone={z} />
      ))}
    </section>
  );
}
