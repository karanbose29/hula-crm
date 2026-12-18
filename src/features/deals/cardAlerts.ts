import { CARD_ALERT_COPY } from "@/constants/boardCard";
import { productTypeTags } from "@/features/product-types/productTypes";

export interface CardAlertInput {
  value: string | null;
  productTypes?: unknown;
  productTypeExpected?: boolean;
}

export type CardAlertId = "productTypeUnknown" | "noValue";

export interface CardAlert {
  id: CardAlertId;
  label: string;
}

export function cardAlerts(card: CardAlertInput): CardAlert[] {
  const alerts: CardAlert[] = [];
  if (card.productTypeExpected === true && productTypeTags(card.productTypes).length === 0) {
    alerts.push({ id: "productTypeUnknown", label: CARD_ALERT_COPY.productTypeUnknown });
  }
  if (card.value === null) alerts.push({ id: "noValue", label: CARD_ALERT_COPY.noValue });
  return alerts;
}
