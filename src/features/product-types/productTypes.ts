import { PRODUCT_TYPES, TSHIRT_PHRASE, TSHIRT_TOKEN } from "@/constants/productTypes";

export interface ProductTypeTag {
  id: string;
  label: string;
  icon: string;
}

export function guessProductTypes(text: string): string[] {
  const normalised = text.replace(TSHIRT_PHRASE, TSHIRT_TOKEN);
  return PRODUCT_TYPES.filter((p) => p.keywords?.test(normalised) === true).map((p) => p.id);
}

function idsOf(raw: unknown): string[] {
  if (typeof raw === "string") return guessProductTypes(raw);
  if (Array.isArray(raw)) return raw.filter((v): v is string => typeof v === "string");
  return [];
}

export function productTypeTags(raw: unknown): ProductTypeTag[] {
  const wanted = new Set(idsOf(raw));
  return PRODUCT_TYPES.filter((p) => wanted.has(p.id)).map(({ id, label, icon }) => ({
    id,
    label,
    icon,
  }));
}
