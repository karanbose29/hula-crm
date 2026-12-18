import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { GMAIL_THREADS_URL } from "@/constants/teamMailbox";
import { err, ok, type Result } from "@/types/result";
import { parseAddress, splitAddresses } from "./mimeParse";

const headerSchema = z.object({ name: z.string(), value: z.string() });
const threadMetadataSchema = z.object({
  id: z.string(),
  messages: z
    .array(
      z.object({
        id: z.string(),
        labelIds: z.array(z.string()).default([]),
        payload: z.object({ headers: z.array(headerSchema).default([]) }).optional(),
      }),
    )
    .default([]),
});

export interface ThreadMetadataMessage {
  id: string;
  labelIds: string[];
  fromEmail: string;
  participants: string[];
}
export interface ThreadMetadata {
  id: string;
  messages: ThreadMetadataMessage[];
}
export type ReadThreadMetadata = (args: {
  id: string;
  signal: AbortSignal;
}) => Promise<Result<ThreadMetadata, AppError>>;

function headerValue(headers: z.infer<typeof headerSchema>[], name: string): string | undefined {
  return headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value;
}

export function toThreadMetadata(raw: z.infer<typeof threadMetadataSchema>): ThreadMetadata {
  return {
    id: raw.id,
    messages: raw.messages.map((m) => {
      const headers = m.payload?.headers ?? [];
      const fromEmail = parseAddress(headerValue(headers, "From") ?? "").email;
      const participants = [
        fromEmail,
        ...splitAddresses(headerValue(headers, "To")),
        ...splitAddresses(headerValue(headers, "Cc")),
      ].filter((a) => a.length > 0);
      return { id: m.id, labelIds: m.labelIds, fromEmail, participants };
    }),
  };
}

export function createThreadMetadataReader(token: string): ReadThreadMetadata {
  return async ({ id, signal }) => {
    signal.throwIfAborted();
    const params = new URLSearchParams({ format: "metadata" });
    for (const name of ["From", "To", "Cc"]) params.append("metadataHeaders", name);
    try {
      const response = await fetch(`${GMAIL_THREADS_URL}/${encodeURIComponent(id)}?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal,
      });
      if (!response.ok)
        return err(
          new AppError(ERROR_IDS.GMAIL_API_EXHAUSTED, "thread metadata request failed", {
            status: response.status,
          }),
        );
      const raw: unknown = await response.json();
      signal.throwIfAborted();
      const parsed = threadMetadataSchema.safeParse(raw);
      return parsed.success
        ? ok(toThreadMetadata(parsed.data))
        : err(new AppError(ERROR_IDS.GMAIL_API_EXHAUSTED, "invalid thread metadata response", {}));
    } catch (cause) {
      signal.throwIfAborted();
      return err(
        new AppError(ERROR_IDS.GMAIL_API_EXHAUSTED, "thread metadata request failed", {
          cause: String(cause),
        }),
      );
    }
  };
}
