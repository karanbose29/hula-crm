import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";

export type LoggedEntity = "deal" | "person" | "organization";

export async function logVendorRecordView(
  db: Db,
  entityType: LoggedEntity,
  entityId: string,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  await db.execute(sql`
    INSERT INTO record_access_log (entity_type, entity_id, action)
    SELECT ${entityType}, ${entityId}::uuid, 'view'
    WHERE wd_vendor_entity_for(${entityType}, ${entityId}::uuid, NULL)
  `);
  signal.throwIfAborted();
}
