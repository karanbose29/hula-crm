import type { CleanupChange } from "./runCleanup";

const HEADER = ["What", "Record id", "Before", "After"];

function cell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function changesCsv(changes: CleanupChange[]): string {
  const lines = [HEADER, ...changes.map((c) => [c.kind, c.id, c.before, c.after])];
  return `${lines.map((l) => l.map(cell).join(",")).join("\n")}\n`;
}
