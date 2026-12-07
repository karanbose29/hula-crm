import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { env } from "@/config/env";
import { createActorAwarePool } from "./actorPool";
import * as schema from "./schema";

export const pool = createActorAwarePool({ connectionString: env.DATABASE_URL });
export const db = drizzle(pool, { schema });

export type Db = NodePgDatabase<typeof schema>;
