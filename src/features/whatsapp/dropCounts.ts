import type { WhatsappDropReason } from "@/constants/whatsapp";

export type DropCounts = Partial<Record<WhatsappDropReason, number>>;

export function addDrop(counts: DropCounts, reason: WhatsappDropReason, by = 1): void {
  counts[reason] = (counts[reason] ?? 0) + by;
}

export function formatDrops(counts: DropCounts): string {
  return Object.entries(counts)
    .map(([reason, n]) => `${reason}=${String(n)}`)
    .join(" ");
}
