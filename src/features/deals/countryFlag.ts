import { COUNTRY_ALIASES, RETIRED_REGION_CODES } from "@/constants/countries";

export interface CountryTag {
  label: string;
  flag: string | null;
}

const REGIONAL_INDICATOR_A = 0x1f1e6;
const LETTER_A = "A".charCodeAt(0);
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

const BRACKETED = /^(.*?)\s*\((.*)\)$/;

function nameKeys(name: string): string[] {
  const lower = name.toLowerCase();
  const match = BRACKETED.exec(lower);
  if (match === null) return [lower];
  return [lower, match[1] ?? "", match[2] ?? ""].filter((key) => key !== "");
}

function allRegionCodes(): string[] {
  return [...ALPHABET].flatMap((first) => [...ALPHABET].map((second) => `${first}${second}`));
}

function indexRegion(index: Map<string, string>, names: Intl.DisplayNames, code: string): void {
  if (RETIRED_REGION_CODES.has(code)) return;
  const name = names.of(code);
  if (name === undefined || name === code) return;
  for (const key of nameKeys(name)) if (!index.has(key)) index.set(key, code);
}

function buildNameIndex(): Map<string, string> {
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const index = new Map<string, string>();
  for (const code of allRegionCodes()) indexRegion(index, names, code);
  for (const [alias, code] of Object.entries(COUNTRY_ALIASES)) index.set(alias, code);
  return index;
}

let nameIndex: Map<string, string> | null = null;

function codeFor(value: string): string | null {
  nameIndex ??= buildNameIndex();
  const key = value.toLowerCase();
  const byName = nameIndex.get(key);
  if (byName !== undefined) return byName;
  const upper = value.toUpperCase();
  if (/^[A-Z]{2}$/.test(upper) && [...nameIndex.values()].includes(upper)) return upper;
  return null;
}

export function isCountryName(value: string): boolean {
  nameIndex ??= buildNameIndex();
  return nameIndex.has(value.trim().toLowerCase());
}

function flagOf(code: string): string {
  return String.fromCodePoint(
    ...[...code].map((letter) => REGIONAL_INDICATOR_A + letter.charCodeAt(0) - LETTER_A),
  );
}

export function countryFlag(raw: string | null | undefined): CountryTag | null {
  const label = (raw ?? "").trim();
  if (label === "") return null;
  const code = codeFor(label);
  return { label, flag: code === null ? null : flagOf(code) };
}
