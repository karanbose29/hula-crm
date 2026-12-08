import type React from "react";
import { formatTimelineEmailDate } from "@/features/email/inboxDate";
import type { WhatsappTimelineMessage } from "@/types/whatsapp";
import { WHATSAPP_STRINGS } from "../strings";

function heading(m: WhatsappTimelineMessage): string {
  if (m.direction === "outbound") return WHATSAPP_STRINGS.sent(m.actorLabel);
  return m.pushName === null
    ? WHATSAPP_STRINGS.receivedUnnamed
    : WHATSAPP_STRINGS.received(m.pushName);
}

function text(m: WhatsappTimelineMessage): string {
  if (m.body !== null) return m.body;
  if (m.mediaType !== null) return WHATSAPP_STRINGS.media(m.mediaType);
  return WHATSAPP_STRINGS.emptyMessage;
}

export function WhatsappMessageCard({
  message,
}: {
  message: WhatsappTimelineMessage;
}): React.ReactNode {
  const at = new Date(message.occurredAt);
  return (
    <div className="rounded-md border border-border bg-card px-3 py-2">
      <p className="text-xs font-medium text-muted-foreground">{heading(message)}</p>
      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-foreground">
        {text(message)}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        <time dateTime={at.toISOString()}>{formatTimelineEmailDate(at.toISOString())}</time>
      </p>
    </div>
  );
}
