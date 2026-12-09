export const PRODUCT_TYPE_FIELD_NAME = "Product type";
export const PRODUCT_TYPE_FIELD_KEY = "product_type";
export const PRODUCT_TYPE_CARD_LIMIT = 1;
export const PRODUCT_TYPE_MISSING_ICON = "⚠️";
export const PRODUCT_TYPE_MISSING_LABEL = "Product type unknown";
export const TSHIRT_PHRASE = /\b(?:t|tee)[- ]?shirts?\b/gi;
export const TSHIRT_TOKEN = " tshirt ";

export interface ProductTypeDef {
  id: string;
  label: string;
  icon: string;
  keywords: RegExp | null;
}

export const PRODUCT_TYPES: readonly ProductTypeDef[] = [
  { id: "tshirts", label: "T-shirts", icon: "👕", keywords: /\btshirts?\b|\btees?\b/i },
  { id: "polos", label: "Polos", icon: "🎽", keywords: /\bpolos?\b/i },
  { id: "shirts", label: "Shirts", icon: "👔", keywords: /\bshirts?\b/i },
  {
    id: "hoodies",
    label: "Hoodies & Sweatshirts",
    icon: "🧥",
    keywords: /\bhood(ie|y)s?\b|\bsweatshirts?\b/i,
  },
  {
    id: "knits",
    label: "Knits",
    icon: "🧶",
    keywords: /\bknit|\bsweaters?\b|\bcardigans?\b|\bjumpers?\b/i,
  },
  {
    id: "jackets",
    label: "Jackets & Outerwear",
    icon: "🧥",
    keywords: /\bjackets?\b|\bouterwear\b|\bpuffers?\b|\bcoats?\b/i,
  },
  { id: "dresses", label: "Dresses", icon: "👗", keywords: /\bdress(es)?\b/i },
  { id: "tops", label: "Tops & Blouses", icon: "👚", keywords: /\bblouses?\b|\btops\b/i },
  { id: "denim", label: "Denim", icon: "👖", keywords: /\bdenim\b|\bjeans\b/i },
  {
    id: "trousers",
    label: "Trousers & Shorts",
    icon: "🩳",
    keywords: /\btrousers\b|\bpants\b|\bjoggers\b|\bshorts\b/i,
  },
  {
    id: "activewear",
    label: "Activewear",
    icon: "🏃",
    keywords: /\bactive ?wear\b|\bsportswear\b|\byoga\b|\bleggings\b|\bgym\b/i,
  },
  { id: "swimwear", label: "Swimwear", icon: "🩱", keywords: /\bswim|\bbikinis?\b/i },
  { id: "kidswear", label: "Kidswear", icon: "🧒", keywords: /\bkids\b|\bchildren|\bbaby\b/i },
  {
    id: "uniforms",
    label: "Uniforms",
    icon: "🦺",
    keywords: /\buniforms?\b|\bscrubs?\b|\bworkwear\b/i,
  },
  { id: "caps", label: "Caps & Hats", icon: "🧢", keywords: /\bcaps?\b|\bhats?\b|\bbeanies?\b/i },
  { id: "bags", label: "Bags", icon: "👜", keywords: /\bbags?\b|\btotes?\b/i },
  { id: "socks", label: "Socks", icon: "🧦", keywords: /\bsocks?\b/i },
  {
    id: "lingerie",
    label: "Lingerie",
    icon: "👙",
    keywords: /\blingerie\b|\bunderwear\b|\bbras?\b/i,
  },
  { id: "merch", label: "Merchandise", icon: "🎁", keywords: /\bmerch/i },
  { id: "multiple", label: "Multiple", icon: "🧩", keywords: null },
  { id: "none", label: "Not a product deal", icon: "🚫", keywords: null },
  { id: "other", label: "Other", icon: "📦", keywords: null },
];
