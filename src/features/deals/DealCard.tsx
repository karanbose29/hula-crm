import type React from "react";
import { avatarColorClass, initials } from "@/lib/avatar";
import { formatCurrency } from "@/lib/formatCurrency";
import { cn } from "@/lib/utils";
import { AlertRow, IdleNote, NextStepRow } from "./CardStatusParts";
import { cardAlerts } from "./cardAlerts";
import { rottingState } from "./cardIndicators";
import { countryFlag } from "./countryFlag";
import { DealStatusBadge } from "./DealStatusBadge";
import type { BoardCard } from "./dealRepo";
import { nextStepLine } from "./nextStepLine";
import { ProductTypeTags } from "./ProductTypeTags";

const ROLE_DESCRIPTION = "draggable deal card";

interface DealCardProps {
  card: BoardCard;
  ownerName: string;
  ownerAvatarUrl?: string | null;
  personName: string | null;
  labels: Array<{ name: string; color: string }>;
  rottingDays: number | null;
  density: "comfortable" | "compact";
  now: Date;
  currency: string;
  onOpen?: () => void;
  elevated?: boolean;
}

function OwnerAvatar({ name, url }: { name: string; url?: string | null }): React.ReactNode {
  if (url !== undefined && url !== null && url !== "") {
    return (
      // biome-ignore lint/performance/noImgElement: tiny board-card avatar, next/image not warranted
      <img
        src={url}
        alt={`owner: ${name}`}
        className="h-5 w-5 shrink-0 rounded-full object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
      />
    );
  }
  return (
    <span
      role="img"
      aria-label={`owner: ${name}`}
      className={cn(
        "flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-semibold uppercase",
        avatarColorClass(name),
      )}
    >
      {initials(name)}
    </span>
  );
}

export function DealCard(props: DealCardProps): React.ReactNode {
  const { card, ownerName, ownerAvatarUrl, personName, labels, rottingDays, density, now, onOpen } =
    props;
  const { elevated, currency } = props;
  const compact = density === "compact";
  const closed = card.status === "won" || card.status === "lost";
  const rot = rottingState(card.stageEnteredAt, closed ? null : rottingDays, now);
  const country = countryFlag(card.country);
  const alerts = cardAlerts(card);
  const showFoot = !compact || rot.rotting;

  return (
    <button
      type="button"
      aria-roledescription={ROLE_DESCRIPTION}
      aria-label={card.title}
      data-deal-id={card.id}
      onClick={onOpen}
      className={cn(
        "flex w-full flex-col overflow-hidden rounded-md border bg-card px-3 text-left shadow-sm transition-[box-shadow,border-color] duration-[120ms] ease-[cubic-bezier(0.2,0,0,1)] hover:shadow-md",
        onOpen !== undefined && "cursor-pointer hover:border-ring",
        elevated === true && "rotate-1 shadow-2xl ring-1 ring-ring/30",
        compact ? "gap-1 py-2" : "gap-1.5 py-3",
      )}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="line-clamp-2 text-sm font-semibold leading-5 text-brand-indigo">
            {card.title}
          </div>
          {personName !== null && (
            <div className="truncate text-xs text-muted-foreground">{personName}</div>
          )}
        </div>
        <DealStatusBadge status={card.status} />
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        {card.value !== null && (
          <span className="font-semibold tabular-nums text-foreground">
            {formatCurrency(card.value, currency)}
          </span>
        )}
        {country !== null && (
          <span
            data-testid="deal-card-country"
            className="inline-flex min-w-0 items-center gap-1 truncate text-muted-foreground"
          >
            {country.flag !== null && <span aria-hidden="true">{country.flag}</span>}
            {country.label}
          </span>
        )}
        <ProductTypeTags raw={card.productTypes} />
        {labels.map((label) => (
          <span
            key={label.name}
            className="rounded-full px-2 py-0.5 text-xs font-medium text-white"
            style={{ backgroundColor: label.color }}
          >
            {label.name}
          </span>
        ))}
      </div>

      <AlertRow alerts={alerts} />

      {!closed && (
        <NextStepRow
          line={nextStepLine(card.nextActivityAt, card.nextActivityTitle ?? null, now)}
        />
      )}

      {showFoot && (
        <div className="flex items-center justify-between">
          {compact ? <span /> : <OwnerAvatar name={ownerName} url={ownerAvatarUrl} />}
          {rot.rotting && <IdleNote days={rot.ageDays} />}
        </div>
      )}
    </button>
  );
}
