import { readFile } from "node:fs/promises";
import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { PILOT_FIELDS } from "@/constants/hulaPilot";
import { err, ok, type Result } from "@/types/result";

const evidenceItem = z.object({
  orgId: z.string().uuid(),
  field: z.enum(PILOT_FIELDS),
  value: z.string().trim().min(1).max(300),
  sourceUrl: z.string().url().startsWith("https://"),
  confidence: z.enum(["high", "medium"]),
  basis: z.enum(["fact", "inference"]),
  note: z.string().max(500).optional(),
});

export const evidenceFile = z.object({
  checkedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  items: z.array(evidenceItem).max(500),
});

export type EvidenceItem = z.infer<typeof evidenceItem>;
export type EvidenceFile = z.infer<typeof evidenceFile>;

export function parseEvidence(raw: unknown): Result<EvidenceFile, AppError> {
  const parsed = evidenceFile.safeParse(raw);
  if (!parsed.success) {
    return err(
      new AppError(ERROR_IDS.HULA_PILOT_EVIDENCE_INVALID, "evidence file is not valid", {
        issues: parsed.error.issues.slice(0, 10).map((i) => `${i.path.join(".")}: ${i.message}`),
      }),
    );
  }
  return ok(parsed.data);
}

export async function readEvidence(
  path: string,
  signal: AbortSignal,
): Promise<Result<EvidenceFile, AppError>> {
  try {
    const text = await readFile(path, { encoding: "utf8", signal });
    return parseEvidence(JSON.parse(text));
  } catch (cause) {
    signal.throwIfAborted();
    return err(
      new AppError(ERROR_IDS.HULA_PILOT_EVIDENCE_INVALID, "evidence file could not be read", {
        path,
        reason: cause instanceof Error ? cause.message : String(cause),
      }),
    );
  }
}
