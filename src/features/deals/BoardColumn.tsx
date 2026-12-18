"use client";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { useRouter } from "next/navigation";
import type React from "react";
import { useState } from "react";
import { useLabelColorResolver } from "@/features/labels/useLabelColorResolver";
import { formatCurrency } from "@/lib/formatCurrency";
import { DealCard } from "./DealCard";
import type { BoardCard } from "./dealRepo";
import { StageAddButton } from "./StageAddButton";
import { StageColumnHeader } from "./StageColumnHeader";
import { StageColumnMenu } from "./StageColumnMenu";

interface DraggableCardProps {
  card: BoardCard;
  rottingDays: number | null;
  density: "comfortable" | "compact";
  now: Date;
  currency: string;
}

function DraggableCard(props: DraggableCardProps): React.ReactNode {
  const { card, rottingDays, density, now, currency } = props;
  const router = useRouter();
  const resolveLabels = useLabelColorResolver("deal");
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: card.id,
    data: { stageId: card.stageId, boardPosition: card.boardPosition },
  });

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      style={{ opacity: isDragging ? 0.4 : undefined }}
    >
      <DealCard
        card={card}
        ownerName={card.ownerName ?? "?"}
        ownerAvatarUrl={card.ownerAvatarUrl}
        personName={card.personName ?? null}
        labels={resolveLabels(card.labels)}
        rottingDays={rottingDays}
        density={density}
        now={now}
        currency={currency}
        onOpen={() => router.push(`/deals/${card.id}`)}
      />
    </div>
  );
}

export interface BoardColumnProps {
  stageId: string;
  stageName: string;
  order: number;
  rottingDays: number | null;
  cards: BoardCard[];
  dealCount: number;
  totalValue: string;
  density: "comfortable" | "compact";
  now: Date;
  pipelineId: string;
  pipelines: Array<{ id: string; name: string; stages: Array<{ id: string; name: string }> }>;
  baseCurrency: string;
}

export function BoardColumn(props: BoardColumnProps): React.ReactNode {
  const { stageId, stageName, rottingDays, cards, dealCount, totalValue, density, now } = props;
  const { pipelineId, pipelines, baseCurrency } = props;
  const { setNodeRef, isOver } = useDroppable({ id: stageId });
  const [collapsed, setCollapsed] = useState(false);

  return (
    <section
      ref={setNodeRef}
      aria-roledescription="stage column"
      aria-label={stageName}
      className={[
        "flex min-w-72 flex-1 flex-col gap-2 overflow-hidden rounded-lg p-2 transition-colors duration-[120ms]",
        collapsed ? "" : "min-h-96",
        isOver ? "bg-status-info-bg ring-2 ring-ring/40" : "bg-muted/40",
      ]
        .join(" ")
        .trim()}
    >
      <StageColumnHeader
        name={stageName}
        dealCount={dealCount}
        total={formatCurrency(totalValue, baseCurrency)}
        menu={
          <StageColumnMenu
            pipelineId={pipelineId}
            stageId={stageId}
            stageName={stageName}
            pipelines={pipelines}
            baseCurrency={baseCurrency}
            collapsed={collapsed}
            onToggleCollapse={() => setCollapsed((v) => !v)}
          />
        }
      />

      {!collapsed && (
        <>
          <ul
            className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto"
            aria-label={`${stageName} deals`}
          >
            {cards.map((card) => (
              <li
                key={card.id}
                className="[content-visibility:auto] [contain-intrinsic-size:auto_96px]"
              >
                <DraggableCard
                  card={card}
                  rottingDays={rottingDays}
                  density={density}
                  now={now}
                  currency={baseCurrency}
                />
              </li>
            ))}
          </ul>

          <StageAddButton
            pipelineId={pipelineId}
            stageId={stageId}
            pipelines={pipelines}
            baseCurrency={baseCurrency}
          />
        </>
      )}
    </section>
  );
}
