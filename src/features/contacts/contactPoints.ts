import { PHONE_MATCH_DIGITS, PHONE_MIN_DIGITS } from "@/constants/cleanup";
import type { ContactPoint } from "@/types/contactPoint";

type LoosePoint = Omit<ContactPoint, "primary"> & { primary?: boolean };

function emailKey(value: string): string {
  return value.trim().toLowerCase();
}

export function phoneKey(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.length >= PHONE_MIN_DIGITS ? digits.slice(-PHONE_MATCH_DIGITS) : value.trim();
}

function combine(points: LoosePoint[], key: (value: string) => string): ContactPoint[] {
  const seen = new Set<string>();
  const kept: LoosePoint[] = [];
  for (const p of points) {
    const k = key(p.value);
    if (k === "" || seen.has(k)) continue;
    seen.add(k);
    kept.push(p);
  }
  const marked = kept.findIndex((p) => p.primary === true);
  const primaryAt = marked === -1 ? 0 : marked;
  return kept.map((p, i) => ({ label: p.label, value: p.value.trim(), primary: i === primaryAt }));
}

export function combineEmails(points: LoosePoint[]): ContactPoint[] {
  return combine(points, emailKey);
}

export function combinePhones(points: LoosePoint[]): ContactPoint[] {
  return combine(points, phoneKey);
}
