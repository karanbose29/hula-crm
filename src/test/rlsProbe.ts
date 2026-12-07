import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import { createActorAwarePool } from "@/db/actorPool";
import * as schema from "@/db/schema";
import type { TestDb } from "./db";

export const RLS_PROBE_ROLE = "wd_rls_probe";

export interface RlsProbe {
  db: NodePgDatabase<typeof schema>;
  pool: Pool;
  close: () => Promise<void>;
}

export async function makeRlsProbe(h: TestDb): Promise<RlsProbe> {
  await h.pool.query(
    `DO $$ BEGIN CREATE ROLE ${RLS_PROBE_ROLE} NOLOGIN; EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL; END $$`,
  );
  await h.pool.query(`GRANT USAGE ON SCHEMA public TO ${RLS_PROBE_ROLE}`);
  await h.pool.query(
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${RLS_PROBE_ROLE}`,
  );
  await h.pool.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${RLS_PROBE_ROLE}`);
  const pool = createActorAwarePool({ connectionString: h.url, max: 2 });
  pool.on("connect", (client) => {
    void client.query(`SET ROLE ${RLS_PROBE_ROLE}`);
  });
  return { db: drizzle(pool, { schema }), pool, close: () => pool.end() };
}
