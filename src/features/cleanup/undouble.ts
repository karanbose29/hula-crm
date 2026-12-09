function comparable(token: string): string {
  return token.replace(/[,;]+$/, "").toLowerCase();
}

export function undouble(name: string): string {
  const tokens = name
    .trim()
    .split(/\s+/)
    .filter((t) => t !== "");
  const half = tokens.length / 2;
  if (tokens.length < 2 || !Number.isInteger(half)) return tokens.join(" ");
  const first = tokens.slice(0, half);
  const second = tokens.slice(half);
  const doubled = first.every((t, i) => comparable(t) === comparable(second[i] ?? ""));
  if (!doubled) return tokens.join(" ");
  return first.map((t) => t.replace(/[,;]+$/, "")).join(" ");
}

export function nameKey(name: string): string {
  return undouble(name).toLowerCase().replace(/[.,]/g, "").replace(/\s+/g, " ").trim();
}
