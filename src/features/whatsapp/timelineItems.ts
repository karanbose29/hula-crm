import { WHATSAPP_HISTORY_ID_PREFIX } from "@/constants/whatsapp";
import type { HistoryItem } from "@/features/deal-workspace/historyTimeline";
import type { WhatsappTimelineMessage } from "@/types/whatsapp";

export function mergeWhatsappItems(
  items: HistoryItem[],
  messages: WhatsappTimelineMessage[],
): HistoryItem[] {
  if (messages.length === 0) return items;
  const whatsappItems: HistoryItem[] = messages.map((m) => ({
    kind: "whatsapp",
    id: `${WHATSAPP_HISTORY_ID_PREFIX}${m.id}`,
    at: new Date(m.occurredAt),
    message: m,
  }));
  return [...items, ...whatsappItems].sort((a, b) => b.at.getTime() - a.at.getTime());
}
