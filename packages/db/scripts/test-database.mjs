// Creates this checkout's test database if it's missing, then prints its URL.
import pg from 'pg';

import {
  TEST_DATABASE_NAME,
  TEST_DATABASE_URL,
  TEST_SERVER_URL,
} from '../src/test/database-url.ts';

const client = new pg.Client({ connectionString: TEST_SERVER_URL });
await client.connect();
try {
  const found = await client.query('select 1 from pg_database where datname = $1', [
    TEST_DATABASE_NAME,
  ]);
  // template0, because a Postgres image upgrade leaves template1 refusing to be copied.
  if (found.rowCount === 0) {
    await client.query(`create database "${TEST_DATABASE_NAME}" template template0`);
  }
} catch (error) {
  // 42P04: another run created it first, which is just as good.
  if (error.code !== '42P04') throw error;
} finally {
  await client.end();
}
console.log(TEST_DATABASE_URL);
