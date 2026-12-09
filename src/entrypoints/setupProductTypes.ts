import { db, pool } from "@/db/client";
import { ensureProductTypeField, guessDealProductTypes } from "@/features/product-types/setup";

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const signal = AbortSignal.timeout(300_000);
  const field = await ensureProductTypeField(db, signal);
  console.warn(
    `product type field ready: key ${field.key}, text values converted ${String(field.converted)}`,
  );
  if (args.has("--guess")) {
    const apply = args.has("--apply");
    const r = await guessDealProductTypes(db, { apply }, signal);
    const types = Object.entries(r.byType)
      .map(([id, n]) => `${id}=${String(n)}`)
      .join(" ");
    console.warn(
      `${apply ? "applied" : "dry run"}: deals without a product type ${String(r.empty)}, guessed ${String(r.guessed)} (${types})`,
    );
  }
  await pool.end();
}

void main();
