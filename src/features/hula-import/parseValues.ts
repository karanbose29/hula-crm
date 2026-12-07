const ISO_LIKE =
  /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?(\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/;
const DMY = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;

function pad(n: string | undefined): string {
  return (n ?? "0").padStart(2, "0");
}

export function parseTimestamp(value: string | undefined): Date | null {
  const v = (value ?? "").trim();
  if (v === "") return null;
  const iso = ISO_LIKE.exec(v);
  if (iso !== null) {
    const [, y, mo, d, hh, mm, ss, frac, zone] = iso;
    const tz = zone === undefined ? "Z" : zone;
    const parsed = new Date(`${y}-${mo}-${d}T${pad(hh)}:${pad(mm)}:${pad(ss)}${frac ?? ""}${tz}`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const dmy = DMY.exec(v);
  if (dmy !== null) {
    const [, d, mo, y, hh, mm, ss] = dmy;
    const parsed = new Date(`${y}-${pad(mo)}-${pad(d)}T${pad(hh)}:${pad(mm)}:${pad(ss)}Z`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  const loose = new Date(v);
  return Number.isNaN(loose.getTime()) ? null : loose;
}

export function parseDateOnly(value: string | undefined): string | null {
  const stamp = parseTimestamp(value);
  return stamp === null ? null : stamp.toISOString().slice(0, 10);
}

export function splitList(value: string | undefined, separator: RegExp): string[] {
  const out: string[] = [];
  for (const part of (value ?? "").split(separator)) {
    const item = part.trim();
    if (item !== "" && !out.includes(item)) out.push(item);
  }
  return out;
}

export function jsonValue(value: string | undefined): unknown {
  const v = (value ?? "").trim();
  if (v === "") return null;
  try {
    return JSON.parse(v) as unknown;
  } catch {
    return null;
  }
}

export function jsonList(value: string | undefined): unknown[] {
  const parsed = jsonValue(value);
  return Array.isArray(parsed) ? parsed : [];
}

export function jsonRecord(value: string | undefined): Record<string, unknown> {
  const parsed = jsonValue(value);
  return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {};
}

export function isTruthy(value: string | undefined): boolean {
  return ["true", "1", "yes", "done"].includes((value ?? "").trim().toLowerCase());
}

export function textOrNull(value: string | undefined): string | null {
  const v = (value ?? "").trim();
  return v === "" ? null : v;
}
