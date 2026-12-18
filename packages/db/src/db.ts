import { CamelCasePlugin, Kysely, PostgresDialect, sql as kyselySql } from 'kysely';
import pg from 'pg';

import { env } from './env';
import type { DB } from './types/database';

export type Database = DB;

const { Pool, types } = pg;

export const sql = kyselySql;

types.setTypeParser(types.builtins.TIMESTAMP, (val) => val);
types.setTypeParser(types.builtins.TIMESTAMPTZ, (val) => val);
types.setTypeParser(types.builtins.DATE, (val) => val);

types.setTypeParser(types.builtins.NUMERIC, (val) => parseFloat(val));

const connectionString = env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL is required to initialize the database pool');
}

const poolConfig = {
  max: env.DB_MAX_CONNECTIONS ?? 10,
  idleTimeoutMillis: env.DB_IDLE_TIMEOUT ?? 10_000,
  maxLifetimeSeconds: env.DB_MAX_LIFETIME ? Math.max(1, Math.floor(env.DB_MAX_LIFETIME / 1000)) : 0,
};

export const pool = new Pool({
  connectionString,
  ...poolConfig,
});

console.info(`[db] pool configured ${JSON.stringify(poolConfig)}`);

export const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool,
  }),
  plugins: [new CamelCasePlugin()],
});

export const authDb = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool,
  }),
});
