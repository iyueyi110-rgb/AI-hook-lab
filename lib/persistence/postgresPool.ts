import { Pool, type PoolConfig } from "pg";

const pools = new Map<string, Pool>();

export function getSharedPostgresPool(connectionString: string): Pool {
  let pool = pools.get(connectionString);
  if (!pool) {
    const config: PoolConfig = {
      connectionString,
      max: 8,
      keepAlive: true,
      keepAliveInitialDelayMillis: 0,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 10_000,
      statement_timeout: 10_000,
      query_timeout: 12_000,
    };
    pool = new Pool(config);
    pools.set(connectionString, pool);
  }
  return pool;
}
