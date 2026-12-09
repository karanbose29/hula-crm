import { readFile } from "node:fs/promises";
import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok, type Result } from "@/types/result";

const biginStageSchema = z.object({
  sequence: z.number().int().positive(),
  id: z.string().min(1),
  display_value: z.string().min(1),
  actual_value: z.string().min(1),
  forecast_type: z.enum(["Open", "Closed Won", "Closed Lost"]),
});

const biginSubPipelineSchema = z.object({
  name: z.string().min(1),
  id: z.string().min(1),
  default: z.boolean(),
  stages: z.array(biginStageSchema).min(1),
});

const biginPipelineSchema = z.object({
  name: z.string().min(1),
  id: z.string().min(1),
  sequence: z.number().int(),
  sub_pipelines: z.array(biginSubPipelineSchema).min(1),
});

export const biginDefinitionsSchema = z.object({
  observed_at: z.string().min(1),
  pipelines: z.array(biginPipelineSchema).min(1),
});

export type BiginDefinitions = z.infer<typeof biginDefinitionsSchema>;
export type BiginStage = z.infer<typeof biginStageSchema>;

export interface BiginSubPipeline {
  teamPipeline: string;
  name: string;
  id: string;
  stages: BiginStage[];
}

export function flattenSubPipelines(defs: BiginDefinitions): BiginSubPipeline[] {
  return defs.pipelines.flatMap((p) =>
    p.sub_pipelines.map((s) => ({
      teamPipeline: p.name,
      name: s.name,
      id: s.id,
      stages: [...s.stages].sort((a, b) => a.sequence - b.sequence),
    })),
  );
}

export function parseBiginDefinitions(raw: string): Result<BiginDefinitions, AppError> {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return err(
      new AppError(ERROR_IDS.HULA_AUDIT_DEFINITIONS_INVALID, "Bigin definitions are not JSON"),
    );
  }
  const parsed = biginDefinitionsSchema.safeParse(json);
  if (!parsed.success) {
    return err(
      new AppError(ERROR_IDS.HULA_AUDIT_DEFINITIONS_INVALID, "Bigin definitions do not match", {
        issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).slice(0, 10),
      }),
    );
  }
  return ok(parsed.data);
}

export async function readBiginDefinitions(
  path: string,
  signal: AbortSignal,
): Promise<Result<BiginDefinitions, AppError>> {
  let raw: string;
  try {
    raw = await readFile(path, { encoding: "utf8", signal });
  } catch (cause) {
    signal.throwIfAborted();
    return err(
      new AppError(ERROR_IDS.HULA_AUDIT_DEFINITIONS_UNREADABLE, "cannot read Bigin definitions", {
        path,
        cause: cause instanceof Error ? cause.message : String(cause),
      }),
    );
  }
  return parseBiginDefinitions(raw);
}
