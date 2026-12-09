import { and, eq, sql } from "drizzle-orm";
import {
  PRODUCT_TYPE_FALLBACK_ID,
  PRODUCT_TYPE_SKIPPED_PIPELINE_PREFIX,
} from "@/constants/productTypeSetup";
import {
  PRODUCT_TYPE_FIELD_KEY,
  PRODUCT_TYPE_FIELD_NAME,
  PRODUCT_TYPES,
} from "@/constants/productTypes";
import { customFieldDefs, deals } from "@/db/schema";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import type { CustomFieldOption } from "@/types/customFields";
import { guessProductTypes } from "./productTypes";

const OPTIONS: CustomFieldOption[] = PRODUCT_TYPES.map(({ id, label }) => ({ id, label }));

async function upsertField(db: DbOrTx, signal: AbortSignal): Promise<string> {
  const [existing] = await db
    .select({ id: customFieldDefs.id, key: customFieldDefs.key })
    .from(customFieldDefs)
    .where(
      and(
        eq(customFieldDefs.targetEntity, "deal"),
        eq(customFieldDefs.name, PRODUCT_TYPE_FIELD_NAME),
      ),
    )
    .limit(1);
  signal.throwIfAborted();
  const values = {
    type: "multi_option" as const,
    options: OPTIONS,
    showInAddForm: true,
    isImportant: true,
  };
  if (existing !== undefined) {
    await db.update(customFieldDefs).set(values).where(eq(customFieldDefs.id, existing.id));
    return existing.key;
  }
  await db.insert(customFieldDefs).values({
    targetEntity: "deal",
    name: PRODUCT_TYPE_FIELD_NAME,
    key: PRODUCT_TYPE_FIELD_KEY,
    ...values,
  });
  return PRODUCT_TYPE_FIELD_KEY;
}

export async function ensureProductTypeField(
  db: DbOrTx,
  signal: AbortSignal,
): Promise<{ key: string; converted: number }> {
  const key = await upsertField(db, signal);
  const textRows = await db
    .select({ id: deals.id, value: sql<string>`${deals.customFields} ->> ${key}` })
    .from(deals)
    .where(sql`jsonb_typeof(${deals.customFields} -> ${key}) = 'string'`);
  signal.throwIfAborted();
  for (const row of textRows) {
    const guessed = guessProductTypes(row.value);
    const ids = guessed.length > 0 ? guessed : [PRODUCT_TYPE_FALLBACK_ID];
    await db
      .update(deals)
      .set({
        customFields: sql`${deals.customFields} || jsonb_build_object(${key}::text, ${JSON.stringify(ids)}::jsonb)`,
      })
      .where(eq(deals.id, row.id));
    signal.throwIfAborted();
  }
  return { key, converted: textRows.length };
}

export interface GuessOutcome {
  empty: number;
  guessed: number;
  byType: Record<string, number>;
}

export async function guessDealProductTypes(
  db: DbOrTx,
  opts: { apply: boolean },
  signal: AbortSignal,
): Promise<GuessOutcome> {
  const key = await upsertField(db, signal);
  const rows = await db.execute<{ id: string; text: string }>(sql`
    SELECT d.id, d.title || ' ' || array_to_string(d.labels, ' ') AS text
    FROM deals d JOIN pipelines p ON p.id = d.pipeline_id
    WHERE p.record_type = 'buyer'
      AND lower(p.name) NOT LIKE ${`${PRODUCT_TYPE_SKIPPED_PIPELINE_PREFIX}%`}
      AND COALESCE(jsonb_array_length(CASE WHEN jsonb_typeof(d.custom_fields -> ${key}) = 'array'
            THEN d.custom_fields -> ${key} END), 0) = 0
  `);
  signal.throwIfAborted();
  const outcome: GuessOutcome = { empty: rows.rows.length, guessed: 0, byType: {} };
  for (const row of rows.rows) {
    const ids = guessProductTypes(row.text);
    if (ids.length === 0) continue;
    outcome.guessed += 1;
    for (const id of ids) outcome.byType[id] = (outcome.byType[id] ?? 0) + 1;
    if (!opts.apply) continue;
    await db
      .update(deals)
      .set({
        customFields: sql`${deals.customFields} || jsonb_build_object(${key}::text, ${JSON.stringify(ids)}::jsonb)`,
      })
      .where(eq(deals.id, row.id));
    signal.throwIfAborted();
  }
  return outcome;
}
