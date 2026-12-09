import {
  BRACKETED_PART,
  DEAL_WORD,
  EDGE_PUNCTUATION,
  MIN_REMOVABLE_NAME_LENGTH,
  SHORT_COUNTRY_LENGTH,
  TITLE_SEPARATOR,
  TRAILING_COUNTRY_MAX_WORDS,
} from "@/constants/cleanup";
import { isCountryName } from "@/features/deals/countryFlag";
import { undouble } from "./undouble";

export interface DealTitleInput {
  title: string;
  personName: string | null;
  ownerName: string | null;
  orgName: string | null;
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isCountry(text: string): boolean {
  const t = text.trim();
  if (t.length <= SHORT_COUNTRY_LENGTH && t !== t.toUpperCase()) return false;
  return isCountryName(t);
}

function tidy(text: string): string {
  return text.replace(/\s+/g, " ").replace(EDGE_PUNCTUATION, "").trim();
}

function removeNames(title: string, names: string[]): string {
  return names.reduce((acc, name) => {
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(name)}(?![\\p{L}\\p{N}])`, "giu");
    return acc.replace(pattern, "");
  }, title);
}

function removeCountrySegments(title: string): string {
  const parts = title.split(TITLE_SEPARATOR);
  let out = "";
  for (let i = 0; i < parts.length; i += 2) {
    const text = (parts[i] ?? "").trim();
    if (text === "" || isCountry(text)) continue;
    out = out === "" ? text : `${out}${parts[i - 1] ?? " "}${text}`;
  }
  return out;
}

function removeTrailingCountry(title: string): string {
  const words = title.split(" ");
  for (let k = Math.min(TRAILING_COUNTRY_MAX_WORDS, words.length - 1); k >= 1; k -= 1) {
    if (isCountry(words.slice(-k).join(" "))) return words.slice(0, -k).join(" ");
  }
  return title;
}

function removableNames(input: DealTitleInput): string[] {
  const raw = [input.personName, input.ownerName].filter((n): n is string => n !== null);
  const names = raw.flatMap((n) => [n.trim(), undouble(n)]);
  return [...new Set(names)]
    .filter((n) => n.length >= MIN_REMOVABLE_NAME_LENGTH)
    .sort((a, b) => b.length - a.length);
}

export function cleanDealTitle(input: DealTitleInput): string {
  let t = undouble(input.title).replace(DEAL_WORD, "");
  t = removeNames(t, removableNames(input));
  t = t.replace(BRACKETED_PART, (whole, inner: string) =>
    inner.trim() === "" || isCountry(inner) ? "" : whole,
  );
  t = tidy(removeTrailingCountry(tidy(removeCountrySegments(t))));
  t = undouble(t);
  if (t !== "") return t;
  const org = undouble(input.orgName ?? "");
  if (org !== "") return org;
  const plain = tidy(undouble(input.title).replace(DEAL_WORD, ""));
  return plain !== "" ? plain : input.title.trim();
}
