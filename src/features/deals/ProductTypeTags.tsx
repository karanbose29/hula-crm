import type React from "react";
import { PRODUCT_TYPE_CARD_LIMIT } from "@/constants/productTypes";
import { productTypeTags } from "@/features/product-types/productTypes";

const CHIP = "inline-flex min-w-0 items-center truncate rounded bg-muted px-1.5 py-0.5 text-xs";

export function ProductTypeTags({ raw }: { raw: unknown }): React.ReactNode {
  const tags = productTypeTags(raw);
  if (tags.length === 0) return null;
  const shown = tags.slice(0, PRODUCT_TYPE_CARD_LIMIT);
  const more = tags.length - shown.length;
  return (
    <>
      {shown.map((tag) => (
        <span key={tag.id} data-testid="deal-card-product-type" className={CHIP}>
          {tag.label}
        </span>
      ))}
      {more > 0 && (
        <span data-testid="deal-card-product-type-more" className="text-xs text-muted-foreground">
          {`+${String(more)}`}
        </span>
      )}
    </>
  );
}
