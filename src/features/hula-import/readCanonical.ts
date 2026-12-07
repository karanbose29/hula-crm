import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { parseCsv } from "@/features/import/csvParse";
import { err, ok, type Result } from "@/types/result";
import { jsonValue } from "./parseValues";

export type Row = Record<string, string>;

export interface CanonicalData {
  organizations: Row[];
  people: Row[];
  deals: Row[];
  notes: Row[];
  activities: Row[];
  stageHistory: Row[];
  recordTypes: Row[];
  owners: Record<string, string>;
}

export interface CanonicalInput {
  dir: string;
  recordTypesFile: string;
  ownersFile: string | null;
}

const CANONICAL_FILES = {
  organizations: "organizations.csv",
  people: "people.csv",
  deals: "deals.csv",
  notes: "notes.csv",
  activities: "activities.csv",
  stageHistory: "stage_history.csv",
} as const;

const ownersSchema = z.record(z.string(), z.string().email());

async function readText(file: string, signal: AbortSignal): Promise<Result<string, AppError>> {
  try {
    return ok(await readFile(file, { encoding: "utf8", signal }));
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    return err(
      new AppError(ERROR_IDS.IMPORT_CANONICAL_FILE_MISSING, "canonical input file cannot be read", {
        file: path.basename(file),
      }),
    );
  }
}

async function readRows(file: string, signal: AbortSignal): Promise<Result<Row[], AppError>> {
  const text = await readText(file, signal);
  if (!text.ok) return text;
  return ok(parseCsv(text.value.replace(/^﻿/, "")).rows);
}

export async function readCanonical(
  input: CanonicalInput,
  signal: AbortSignal,
): Promise<Result<CanonicalData, AppError>> {
  const tables: Partial<Record<keyof typeof CANONICAL_FILES, Row[]>> = {};
  for (const [key, name] of Object.entries(CANONICAL_FILES) as [
    keyof typeof CANONICAL_FILES,
    string,
  ][]) {
    const rows = await readRows(path.join(input.dir, name), signal);
    if (!rows.ok) return rows;
    tables[key] = rows.value;
  }
  const recordTypes = await readRows(input.recordTypesFile, signal);
  if (!recordTypes.ok) return recordTypes;
  let owners: Record<string, string> = {};
  if (input.ownersFile !== null) {
    const text = await readText(input.ownersFile, signal);
    if (!text.ok) return text;
    const parsed = ownersSchema.safeParse(jsonValue(text.value));
    if (!parsed.success) {
      return err(
        new AppError(
          ERROR_IDS.IMPORT_CANONICAL_PLAN_INVALID,
          "owners file must map names to emails",
          {},
        ),
      );
    }
    owners = parsed.data;
  }
  return ok({
    organizations: tables.organizations ?? [],
    people: tables.people ?? [],
    deals: tables.deals ?? [],
    notes: tables.notes ?? [],
    activities: tables.activities ?? [],
    stageHistory: tables.stageHistory ?? [],
    recordTypes: recordTypes.value,
    owners,
  });
}
