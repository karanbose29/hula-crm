import { AsyncLocalStorage } from "node:async_hooks";
import { Pool, type PoolClient, type PoolConfig, type QueryConfig, type QueryResult } from "pg";
import { ACTOR_GUC } from "@/constants/actors";

export interface DbActor {
  userId: string | null;
  viaClientId: string | null;
}

const NO_ACTOR: DbActor = { userId: null, viaClientId: null };
const actorStorage = new AsyncLocalStorage<DbActor>();
const appliedActorKey = new WeakMap<PoolClient, string>();

const APPLY_ACTOR_SQL = `select set_config('${ACTOR_GUC.id}', $1, false), set_config('${ACTOR_GUC.viaClient}', $2, false)`;

export function runAsDbActor<T>(actor: DbActor, fn: () => Promise<T>): Promise<T> {
  return actorStorage.run(actor, async () => await fn());
}

export function currentDbActor(): DbActor {
  return actorStorage.getStore() ?? NO_ACTOR;
}

async function applyActor(client: PoolClient, actor: DbActor): Promise<void> {
  const key = `${actor.userId ?? ""}|${actor.viaClientId ?? ""}`;
  if (appliedActorKey.get(client) === key) return;
  await client.query(APPLY_ACTOR_SQL, [actor.userId ?? "", actor.viaClientId ?? ""]);
  appliedActorKey.set(client, key);
}

type ConnectCallback = Parameters<Pool["connect"]>[0];

export function createActorAwarePool(config: PoolConfig): Pool {
  const pool = new Pool(config);
  const baseConnect = pool.connect.bind(pool);

  async function connectAsActor(): Promise<PoolClient> {
    const actor = currentDbActor();
    const client = await baseConnect();
    try {
      await applyActor(client, actor);
    } catch (error) {
      client.release(true);
      throw error;
    }
    return client;
  }

  async function queryAsActor(
    config: QueryConfig | string,
    values?: unknown[],
  ): Promise<QueryResult> {
    const client = await connectAsActor();
    try {
      const result = await client.query(config, values);
      client.release();
      return result;
    } catch (error) {
      client.release(true);
      throw error;
    }
  }

  function connect(callback?: ConnectCallback): Promise<PoolClient> | undefined {
    if (callback !== undefined) {
      baseConnect(callback);
      return undefined;
    }
    return connectAsActor();
  }

  return Object.assign(pool, { connect, query: queryAsActor });
}

export function enterDbActor(actor: DbActor): void {
  actorStorage.enterWith(actor);
}
