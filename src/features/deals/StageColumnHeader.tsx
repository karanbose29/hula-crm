import type React from "react";

interface StageColumnHeaderProps {
  name: string;
  dealCount: number;
  total: string;
  menu: React.ReactNode;
}

export function StageColumnHeader(props: StageColumnHeaderProps): React.ReactNode {
  const { name, dealCount, total, menu } = props;
  return (
    <header className="flex flex-col gap-0.5 border-b-2 border-brand-indigo/15 px-1 pb-2">
      <div className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold leading-5 text-foreground">
          {name}
        </h2>
        <span
          data-testid="stage-deal-count"
          className="rounded-full bg-card px-1.5 text-xs font-medium tabular-nums text-muted-foreground ring-1 ring-border"
        >
          {dealCount}
        </span>
        {menu}
      </div>
      <span data-testid="stage-total" className="text-xs tabular-nums text-muted-foreground">
        {total}
      </span>
    </header>
  );
}
