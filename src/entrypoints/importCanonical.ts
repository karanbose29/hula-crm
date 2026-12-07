import { parseArgs } from "node:util";
import { db, pool } from "@/db/client";
import { importCanonical } from "@/features/hula-import/importCanonical";

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      dir: { type: "string" },
      "record-types": { type: "string" },
      owners: { type: "string" },
      as: { type: "string" },
      apply: { type: "boolean", default: false },
    },
  });
  if (values.dir === undefined || values["record-types"] === undefined || values.as === undefined) {
    console.error(
      "usage: --dir <canonical folder> --record-types <record_types.csv> --as <admin email> [--owners owners.json] [--apply]",
    );
    process.exitCode = 2;
    return;
  }
  const result = await importCanonical(
    db,
    {
      dir: values.dir,
      recordTypesFile: values["record-types"],
      ownersFile: values.owners ?? null,
      runAsEmail: values.as,
      apply: values.apply,
    },
    AbortSignal.timeout(30 * 60_000),
  );
  await pool.end();
  if (!result.ok) {
    console.error(`${result.error.id}: ${result.error.message}`);
    console.error(JSON.stringify(result.error.context ?? {}, null, 2));
    process.exitCode = 1;
    return;
  }
  console.warn(JSON.stringify(result.value, null, 2));
  console.warn(
    result.value.applied
      ? "IMPORT APPLIED"
      : "DRY RUN ONLY: nothing was written. Add --apply to import.",
  );
}

void main();
