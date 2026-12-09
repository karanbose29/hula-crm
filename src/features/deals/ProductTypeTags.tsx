import type React from "react";
import {
  PRODUCT_TYPE_CARD_LIMIT,
  PRODUCT_TYPE_MISSING_ICON,
  PRODUCT_TYPE_MISSING_LABEL,
} from "@/constants/productTypes";
import { productTypeTags } from "@/features/product-types/productTypes";

export function ProductTypeTags({
  raw,
  expected,
}: {
  raw: unknown;
  expected: boolean;
}): React.ReactNode {
  const tags = productTypeTags(raw);
  if (tags.length === 0) {
    if (!expected) return null;
    return (
      <span
        data-testid="deal-card-product-type-missing"
        className="inline-flex min-w-0 items-center gap-1 truncate rounded bg-amber-100 px-1 font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300"
      >
        <span aria-hidden="true">{PRODUCT_TYPE_MISSING_ICON}</span>
        {PRODUCT_TYPE_MISSING_LABEL}
      </span>
    );
  }
  const shown = tags.slice(0, PRODUCT_TYPE_CARD_LIMIT);
  const more = tags.length - shown.length;
  return (
    <>
      {shown.map((tag) => (
        <span
          key={tag.id}
          data-testid="deal-card-product-type"
          className="inline-flex min-w-0 items-center gap-1 truncate text-muted-foreground"
        >
          <span aria-hidden="true">{tag.icon}</span>
          {tag.label}
        </span>
      ))}
      {more > 0 && (
        <span data-testid="deal-card-product-type-more" className="text-muted-foreground">
          {`+${String(more)}`}
        </span>
      )}
    </>
  );
}
