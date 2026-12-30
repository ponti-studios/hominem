/**
 * REST/DB performance benchmark suite for services/api.
 *
 * Calls the real application services/repositories against the local TEST Postgres on port 4433.
 * It writes only synthetic `bench-rest-<runId>-*` rows and deletes them when each group ends.
 * Writes JSON to `$BENCH_OUT` when set; run it with `just bench rest`.
 */
import { createHmac, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { pool } from '@hominem/db/core';
import { PossessionRepository } from '@hominem/db/possessions';
import { TEST_DATABASE_URL } from '@hominem/db/test/database-url';
import type { DbHandle } from '@hominem/db/transaction';
import { redis } from '@hominem/queues/redis';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, describe, it } from 'vitest';

import { listCareerApplications } from '../../src/application/career.service';
import { listCollections } from '../../src/application/collections.service';
import { listFiles } from '../../src/application/files.service';
import { listBills } from '../../src/application/finance-bills.service';
import { searchTransactions } from '../../src/application/finance.service';
import { updateFinanceTransactions } from '../../src/application/finance.transactions-management.service';
import { listMemoryStamps } from '../../src/application/memory.service';
import { NoteService } from '../../src/application/notes.service';
import { getPersonPeople, searchPeople } from '../../src/application/people.service';
import { imagesByPossession, listPossessions } from '../../src/application/possessions.service';
import { getTravelJourney, listTravelJourneys } from '../../src/application/travel-read.service';
import { betterAuthServer } from '../../src/auth/better-auth';
import { createAuthMiddleware } from '../../src/middleware/auth';
import { rateLimit, redisCounter } from '../../src/middleware/rate-limit';
import {
  cleanupUsers,
  countStatements,
  explainQuery,
  instrumentPool,
  rows,
  runBench,
  seedUser,
  timeRuns,
  writeResults,
  type BenchRow,
  type SqlState,
} from './harness';

const createdUsers = new Set<string>();

const requireFromDb = createRequire(
  fileURLToPath(new URL('../../../../packages/db/package.json', import.meta.url)),
);
const kyselyModule: {
  CamelCasePlugin: new () => unknown;
  Kysely: new (config: { dialect: unknown; plugins?: unknown[] }) => DbHandle;
  PostgresDialect: new (config: { pool: unknown }) => unknown;
} = await import(pathToFileURL(requireFromDb.resolve('kysely')).href);

async function makeUser(label: string): Promise<string> {
  const id = await seedUser(label);
  createdUsers.add(id);
  return id;
}

async function dropUser(id: string): Promise<void> {
  await cleanupUsers([id]);
  createdUsers.delete(id);
}

async function retryWithConnect(url: string, options: Record<string, unknown>) {
  const requireFromQueues = createRequire(
    fileURLToPath(new URL('../../../../packages/queues/package.json', import.meta.url)),
  );
  const ioredisPath = requireFromQueues.resolve('ioredis');
  const mod: {
    default: new (
      url: string,
      options: Record<string, unknown>,
    ) => {
      eval: (...args: unknown[]) => Promise<unknown>;
      on: (event: string, handler: () => void) => void;
      connect: () => Promise<void>;
      disconnect: () => void;
    };
  } = await import(pathToFileURL(ioredisPath).href);
  return new mod.default(url, options);
}

afterAll(async () => {
  await cleanupUsers([...createdUsers]);
  createdUsers.clear();
  writeResults();
});

describe('REST/DB performance benchmarks', () => {
  it('finance batch category/tags update (100/1000 ids)', async () => {
    const userId = await makeUser('finance-batch');
    try {
      const account = (
        await pool.query<{ id: string }>(
          `INSERT INTO app.finance_accounts (user_id, name, account_type, currency_code)
           VALUES ($1, 'Bench Checking', 'checking', 'USD') RETURNING id`,
          [userId],
        )
      ).rows[0]!.id;
      const categoryId = (
        await pool.query<{ id: string }>(
          `INSERT INTO app.finance_categories (user_id, name)
           VALUES ($1, 'Bench Category') RETURNING id`,
          [userId],
        )
      ).rows[0]!.id;
      const tagIds = (
        await pool.query<{ id: string }>(
          `INSERT INTO app.tags (id, owner_userid, name, slug, path) VALUES
             (md5($1 || ':tag:1')::uuid, $1, 'BenchTagOne', 'bench-tag-one', 'bench_tag_one'::ltree),
             (md5($1 || ':tag:2')::uuid, $1, 'BenchTagTwo', 'bench-tag-two', 'bench_tag_two'::ltree)
           RETURNING id`,
          [userId],
        )
      ).rows.map((row) => row.id);
      await pool.query(
        `INSERT INTO app.finance_transactions
           (id, user_id, account_id, amount, transaction_type, description, merchant_name, posted_on, currency_code)
         SELECT md5($1 || ':tx:' || g::text)::uuid,
                $1, $2, -(10.5 + (g % 50)), 'debit',
                'Bench purchase ' || g::text,
                'Bench Merchant ' || (g % 10)::text,
                current_date - (g % 365)::int,
                'USD'
         FROM generate_series(1, 1000) g`,
        [userId, account],
      );
      const ids100 = (
        await pool.query<{ id: string }>(
          `SELECT id FROM app.finance_transactions WHERE user_id = $1 ORDER BY id LIMIT 100`,
          [userId],
        )
      ).rows.map((row) => row.id);
      const ids1000 = (
        await pool.query<{ id: string }>(
          `SELECT id FROM app.finance_transactions WHERE user_id = $1 ORDER BY id LIMIT 1000`,
          [userId],
        )
      ).rows.map((row) => row.id);

      await runBench(
        'finance batch category update (100 ids, 1 tag)',
        'finance',
        () =>
          updateFinanceTransactions(userId, ids100, {
            action: 'category',
            categoryId,
            tagIds: [tagIds[0]!],
          }),
        { iterations: 5, warmup: 1, injectDelay: { iterations: 2 } },
      );
      await runBench(
        'finance batch category update (1000 ids, 1 tag)',
        'finance',
        () =>
          updateFinanceTransactions(userId, ids1000, {
            action: 'category',
            categoryId,
            tagIds: [tagIds[0]!],
          }),
        {
          iterations: 3,
          warmup: 1,
          notes:
            'applyClassification loop per id inside one transaction; 2ms injection extrapolated linearly',
        },
      );
      await runBench(
        'finance batch tags update (100 ids, 2 tags)',
        'finance',
        () =>
          updateFinanceTransactions(userId, ids100, {
            action: 'tags',
            tagIds: [tagIds[0]!, tagIds[1]!],
          }),
        { iterations: 5, warmup: 1, injectDelay: { iterations: 2 } },
      );
      await runBench(
        'finance batch tags update (1000 ids, 2 tags)',
        'finance',
        () =>
          updateFinanceTransactions(userId, ids1000, {
            action: 'tags',
            tagIds: [tagIds[0]!, tagIds[1]!],
          }),
        {
          iterations: 3,
          warmup: 1,
          notes:
            'delete + 2 inserts per id inside one transaction; 2ms injection extrapolated linearly',
        },
      );
    } finally {
      await dropUser(userId);
    }
  });

  it('career applications list (limit 20/50)', async () => {
    const userId = await makeUser('career');
    try {
      await pool.query(
        `INSERT INTO app.career_applications
           (owner_userid, company, title, applied_at, status, location, source)
         SELECT $1, 'Company ' || g::text, 'Role ' || g::text,
                current_date - g::int, 'WISHLIST', 'Remote', 'bench'
         FROM generate_series(1, 60) g`,
        [userId],
      );
      await runBench(
        'career applications list (limit 20)',
        'career',
        () => listCareerApplications(userId, { limit: 20 }),
        { iterations: 10, warmup: 2, injectDelay: { iterations: 5 } },
      );
      await runBench(
        'career applications list (limit 50)',
        'career',
        () => listCareerApplications(userId, { limit: 50 }),
        { iterations: 10, warmup: 2, injectDelay: { iterations: 5 } },
      );
    } finally {
      await dropUser(userId);
    }
  });

  it('collections list (20/50)', async () => {
    const userId = await makeUser('collections');
    try {
      await pool.query(
        `INSERT INTO app.collections (id, owner_userid, name, description, visibility, createdat, updatedat)
         SELECT md5($1 || ':col:' || g::text)::uuid,
                $1, 'Collection ' || g::text, 'Bench collection', 'private',
                now() - (g || ' seconds')::interval, now() - (g || ' seconds')::interval
         FROM generate_series(1, 60) g`,
        [userId],
      );
      await pool.query(
        `INSERT INTO app.collection_items (owner_userid, collection_id, entity_table, entity_id, sort_order)
         SELECT $1, md5($1 || ':col:' || g::text)::uuid, 'app.notes'::regclass,
                md5($1 || ':item:' || g::text)::uuid, 0
         FROM generate_series(1, 15) g`,
        [userId],
      );
      await runBench(
        'collections list (limit 20)',
        'collections',
        () => listCollections(userId, { limit: 20 }),
        { iterations: 10, warmup: 2, injectDelay: { iterations: 5 } },
      );
      await runBench(
        'collections list (limit 50)',
        'collections',
        () => listCollections(userId, { limit: 50 }),
        { iterations: 10, warmup: 2, injectDelay: { iterations: 5 } },
      );
    } finally {
      await dropUser(userId);
    }
  });

  it('people search/list', async () => {
    const userId = await makeUser('people');
    try {
      await pool.query(
        `INSERT INTO app.people (id, owner_userid, first_name, last_name, display_name, person_type)
         SELECT md5($1 || ':person:' || g::text)::uuid,
                $1, 'Bench', 'Person ' || g::text, g::text || ' Searchable Person', 'external'
         FROM generate_series(1, 500) g`,
        [userId],
      );
      await pool.query(
        `INSERT INTO app.organizations (id, owner_userid, name)
         VALUES (md5($1 || ':org')::uuid, $1, 'Bench Org')`,
        [userId],
      );
      await pool.query(
        `INSERT INTO app.tags (id, owner_userid, name, slug, path)
         VALUES (md5($1 || ':tag')::uuid, $1, 'BenchPeopleTag', 'bench-people-tag', 'bench_people'::ltree)`,
        [userId],
      );
      await pool.query(
        `INSERT INTO app.person_contact_methods (owner_userid, person_id, kind, value, is_primary, source)
         SELECT $1, md5($1 || ':person:' || g::text)::uuid, 'email',
                'person' || g::text || '@bench.test', true, 'bench'
         FROM generate_series(1, 500) g`,
        [userId],
      );
      await pool.query(
        `INSERT INTO app.person_contact_methods (owner_userid, person_id, kind, value, is_primary, source)
         SELECT $1, md5($1 || ':person:' || g::text)::uuid, 'phone',
                '+1555' || lpad(g::text, 7, '0'), true, 'bench'
         FROM generate_series(1, 500) g`,
        [userId],
      );
      await pool.query(
        `INSERT INTO app.organization_memberships (owner_userid, organization_id, person_id, is_primary, source)
         SELECT $1, md5($1 || ':org')::uuid, md5($1 || ':person:' || g::text)::uuid, true, 'bench'
         FROM generate_series(1, 500) g`,
        [userId],
      );
      await pool.query(
        `INSERT INTO app.tag_assignments (tag_id, entity_id, entity_table)
         SELECT md5($1 || ':tag')::uuid, md5($1 || ':person:' || g::text)::uuid, 'app.people'::regclass
         FROM generate_series(1, 500) g`,
        [userId],
      );
      await runBench(
        'people search (10 of 500 people)',
        'people',
        () => searchPeople({ ownerUserId: userId, query: 'Searchable', limit: 10 }),
        { iterations: 10, warmup: 2, injectDelay: { iterations: 5 } },
      );
      await runBench(
        'people list/lookup (10 of 500 people)',
        'people',
        () => getPersonPeople({ ownerUserId: userId, query: 'Searchable', limit: 10 }),
        { iterations: 10, warmup: 2, injectDelay: { iterations: 5 } },
      );
    } finally {
      await dropUser(userId);
    }
  });

  it('travel trip history', async () => {
    const userId = await makeUser('travel');
    try {
      await pool.query(
        `INSERT INTO app.places (id, owner_userid, name, country, place_type)
         SELECT md5($1 || ':place:' || g::text)::uuid,
                $1, 'Place ' || g::text, 'Country ' || (g % 5)::text, 'city'
         FROM generate_series(1, 30) g`,
        [userId],
      );
      await pool.query(
        `INSERT INTO app.travel_places (place_id, owner_userid, want_to_go, archived)
         SELECT id, owner_userid, false, false FROM app.places WHERE owner_userid = $1`,
        [userId],
      );
      await pool.query(
        `INSERT INTO app.travel_journeys
           (id, owner_userid, name, start_date, end_date, purpose, archived)
         SELECT md5($1 || ':journey:' || g::text)::uuid,
                $1, 'Trip ' || g::text,
                current_date - (g * 30)::int, current_date - (g * 30)::int + 7,
                'leisure', false
         FROM generate_series(1, 50) g`,
        [userId],
      );
      await pool.query(
        `INSERT INTO app.travel_journey_segments
           (id, owner_userid, journey_id, seq, place_id, arrival_date, departure_date)
         SELECT md5($1 || ':seg:' || g::text || ':' || s::text)::uuid,
                $1, md5($1 || ':journey:' || g::text)::uuid, s,
                md5($1 || ':place:' || (((g + s) % 30) + 1)::text)::uuid,
                current_date - (g * 30)::int + ((s - 1) * 3)::int,
                current_date - (g * 30)::int + ((s - 1) * 3 + 2)::int
         FROM generate_series(1, 50) g
         CROSS JOIN generate_series(1, 2) s`,
        [userId],
      );
      await pool.query(
        `INSERT INTO app.travel_transport
           (id, owner_userid, date, mode, origin, destination, carrier, journey_id)
         SELECT md5($1 || ':leg:' || g::text)::uuid,
                $1, current_date - (g * 30)::int + 1, 'air',
                CASE g % 4 WHEN 0 THEN 'XAA' WHEN 1 THEN 'XBB' WHEN 2 THEN 'XCC' ELSE 'XDD' END,
                CASE g % 4 WHEN 0 THEN 'XBB' WHEN 1 THEN 'XCC' WHEN 2 THEN 'XDD' ELSE 'XAA' END,
                'Bench Air', md5($1 || ':journey:' || g::text)::uuid
         FROM generate_series(1, 50) g`,
        [userId],
      );
      const journeyId = (
        await pool.query<{ id: string }>(
          `SELECT id FROM app.travel_journeys WHERE owner_userid = $1 ORDER BY start_date DESC LIMIT 1`,
          [userId],
        )
      ).rows[0]!.id;
      await runBench(
        'travel list journeys (50 trips, 20 per page)',
        'travel',
        () => listTravelJourneys(userId, { limit: 20, offset: 0, archived: false }),
        { iterations: 10, warmup: 2 },
      );
      await runBench(
        'travel trip detail (50 legs, airport lookups)',
        'travel',
        () => getTravelJourney(userId, { id: journeyId }),
        { iterations: 5, warmup: 1, injectDelay: { iterations: 2 } },
      );
    } finally {
      await dropUser(userId);
    }
  });

  it('finance bills list', async () => {
    const userId = await makeUser('bills');
    try {
      const account = (
        await pool.query<{ id: string }>(
          `INSERT INTO app.finance_accounts (user_id, name, account_type, currency_code)
           VALUES ($1, 'Bench Bills Checking', 'checking', 'GBP') RETURNING id`,
          [userId],
        )
      ).rows[0]!.id;
      await pool.query(
        `INSERT INTO app.finance_bills
           (user_id, name, kind, payment_method, amount_model, expected_amount_cents, currency_code,
            cadence, due_day, status, type, merchant_match)
         SELECT $1, 'Bill ' || g::text, 'electricity',
                CASE WHEN g <= 20 THEN 'pay_as_you_go' ELSE 'direct_debit' END,
                CASE WHEN g <= 20 THEN 'top_up' ELSE 'fixed' END,
                5000, 'GBP', 'monthly', 15, 'active', 'confirmed',
                ARRAY['bench merchant ' || (g % 5)::text]
         FROM generate_series(1, 50) g`,
        [userId],
      );
      await pool.query(
        `INSERT INTO app.finance_bill_balance_entries
           (user_id, bill_id, checked_at, balance_cents, supply_status, source)
         SELECT b.user_id, b.id, now() - ((s * 0.5) || ' days')::interval,
                10000 - s * 150, 'connected', 'user_report'
         FROM app.finance_bills b
         CROSS JOIN generate_series(1, 2) s
         WHERE b.user_id = $1 AND b.amount_model = 'top_up'`,
        [userId],
      );
      await pool.query(
        `INSERT INTO app.finance_transactions
           (id, user_id, account_id, amount, transaction_type, description, merchant_name, posted_on, currency_code)
         SELECT md5($1 || ':bill-tx:' || g::text)::uuid,
                $1, $2, -50, 'debit', 'Bill payment ' || g::text,
                'Bench merchant ' || (g % 5)::text, current_date - (g % 30)::int, 'GBP'
         FROM generate_series(1, 200) g`,
        [userId, account],
      );
      await runBench(
        'finance bills list (50 bills, 20 top-up)',
        'finance',
        () => listBills(userId),
        { iterations: 10, warmup: 2, injectDelay: { iterations: 5 } },
      );
    } finally {
      await dropUser(userId);
    }
  });

  it('files list with 100KB text per file', async () => {
    const userId = await makeUser('files');
    try {
      await pool.query(
        `INSERT INTO app.files
           (id, owner_userid, storage_key, original_name, mimetype, size, url, status,
            text_content, metadata)
         SELECT md5($1 || ':file:' || g::text)::uuid,
                $1, 'bench/file-' || g::text || '.txt', 'file-' || g::text || '.txt',
                'text/plain', 102400,
                'https://store.example.test/bench/file-' || g::text || '.txt',
                'ready', repeat('x', 102400), '{"bench":true}'::jsonb
         FROM generate_series(1, 20) g`,
        [userId],
      );
      await runBench(
        'files list (20 files, 100KB text each)',
        'files',
        () => listFiles(userId, { limit: 20 }),
        {
          iterations: 10,
          warmup: 2,
          payload: (result) => Buffer.byteLength(JSON.stringify(result)),
          notes: 'service payload bytes (route zod parse excluded)',
        },
      );
    } finally {
      await dropUser(userId);
    }
  });

  it('possessions default list (2000 rows with images)', async () => {
    const userId = await makeUser('possessions');
    try {
      await pool.query(
        `INSERT INTO app.files
           (id, owner_userid, storage_key, original_name, mimetype, size, url, status)
         SELECT md5($1 || ':file:' || g::text)::uuid,
                $1, 'bench/poss-' || g::text || '.jpg', 'img-' || g::text || '.jpg',
                'image/jpeg', 50000,
                'https://store.example.test/bench/poss-' || g::text || '.jpg', 'ready'
         FROM generate_series(1, 2000) g`,
        [userId],
      );
      await pool.query(
        `INSERT INTO app.possessions (id, owner_userid, name, possession_type, status)
         SELECT md5($1 || ':poss:' || g::text)::uuid,
                $1, 'Bench Possession ' || g::text, 'electronics', 'owned'
         FROM generate_series(1, 2000) g`,
        [userId],
      );
      await pool.query(
        `INSERT INTO app.possession_images
           (id, owner_userid, possession_id, path, display_order, original_filename, file_id)
         SELECT md5($1 || ':img:' || g::text)::uuid,
                $1, md5($1 || ':poss:' || g::text)::uuid,
                'bench/poss-' || g::text || '.jpg', 0, 'img-' || g::text || '.jpg',
                md5($1 || ':file:' || g::text)::uuid
         FROM generate_series(1, 2000) g`,
        [userId],
      );
      await runBench(
        'possessions default list (2000 rows, 1 image each)',
        'possessions',
        async () => {
          const possessions = await listPossessions(userId, { status: [] });
          const images = await imagesByPossession(
            userId,
            possessions.map((possession) => possession.id),
          );
          return { possessions, images };
        },
        {
          iterations: 10,
          warmup: 2,
          payload: (result) => Buffer.byteLength(JSON.stringify(result)),
          notes: 'default page returns 100 of 2000 with their image DTOs signed',
        },
      );
    } finally {
      await dropUser(userId);
    }
  });

  it('memory ids/stamps (50k)', async () => {
    const userId = await makeUser('memory');
    try {
      await pool.query(
        `INSERT INTO app.notes (owner_userid, kind, title, content, excerpt, createdat, updatedat)
         SELECT $1, 'memory',
                'Memory ' || g::text,
                'Memory content ' || g::text || ' ' || md5(g::text),
                left('Memory content ' || g::text, 240),
                now() - (g || ' seconds')::interval,
                now() - (g || ' seconds')::interval
         FROM generate_series(1, 50000) g`,
        [userId],
      );
      await runBench(
        'memory ids/stamps (first page of 50k memories)',
        'memory',
        () => listMemoryStamps(userId),
        {
          iterations: 10,
          warmup: 2,
          payload: (result) => Buffer.byteLength(JSON.stringify(result)),
          notes: 'databaseTime() + one listStamps query',
        },
      );
    } finally {
      await dropUser(userId);
    }
  });

  it('finance transaction text search at 100k rows (+ rolled-back trigram test)', async () => {
    const userId = await makeUser('finance-search');
    try {
      const account = (
        await pool.query<{ id: string }>(
          `INSERT INTO app.finance_accounts (user_id, name, account_type, currency_code)
           VALUES ($1, 'Bench Search Checking', 'checking', 'USD') RETURNING id`,
          [userId],
        )
      ).rows[0]!.id;
      await pool.query(
        `INSERT INTO app.finance_categories (id, user_id, name)
         SELECT md5($1 || ':cat:' || g::text)::uuid, $1, 'Bench Category ' || g::text
         FROM generate_series(1, 5) g`,
        [userId],
      );
      await pool.query(
        `INSERT INTO app.finance_transactions
           (id, user_id, account_id, amount, transaction_type, description, merchant_name,
            posted_on, currency_code, category_id)
         SELECT md5($1 || ':tx:' || g::text)::uuid,
                $1, $2, -((g % 1000 + 1)::numeric / 100), 'debit',
                CASE
                  WHEN g % 100 = 0 THEN 'Blue Bottle Coffee morning latte'
                  WHEN g % 37 = 0 THEN 'Coffee shop purchase ' || g::text
                  ELSE 'Generic grocery purchase ' || g::text
                END,
                CASE
                  WHEN g % 100 = 0 THEN 'Blue Bottle Coffee'
                  WHEN g % 37 = 0 THEN 'Corner Coffee'
                  ELSE 'Shop ' || (g % 50)::text
                END,
                current_date - (g % 365)::int,
                'USD',
                md5($1 || ':cat:' || (((g - 1) % 5) + 1)::text)::uuid
         FROM generate_series(1, 100000) g`,
        [userId, account],
      );
      await pool.query('ANALYZE app.finance_transactions');
      await pool.query('ANALYZE app.finance_accounts');
      await pool.query('ANALYZE app.finance_categories');

      await runBench(
        'finance transaction text search (100k rows, "coffee")',
        'finance',
        () => searchTransactions(userId, { text: 'coffee', limit: 20 }),
        {
          iterations: 10,
          warmup: 2,
          payload: (result) => Buffer.byteLength(JSON.stringify(result)),
          notes:
            'paged rows + filtered count + total count in parallel, then tag names; existing trigram indexes present but plan is Seq Scan because the OR spans joined tables',
        },
      );

      const financeExplainSql = `SELECT t.id
        FROM app.finance_transactions t
        INNER JOIN app.finance_accounts a ON a.id = t.account_id
        LEFT JOIN app.finance_categories c ON c.id = t.category_id
        WHERE t.user_id = $1
          AND (
            lower(t.description) LIKE lower($2)
            OR lower(t.merchant_name) LIKE lower($2)
            OR lower(c.name) LIKE lower($2)
            OR lower(a.name) LIKE lower($2)
            OR lower(t.description) % lower($3)
            OR lower(t.merchant_name) % lower($3)
            OR lower(c.name) % lower($3)
            OR lower(a.name) % lower($3)
          )
        ORDER BY greatest(
          similarity(lower(coalesce(t.description, '')), lower($3)),
          similarity(lower(coalesce(t.merchant_name, '')), lower($3)),
          similarity(lower(coalesce(c.name, '')), lower($3)),
          similarity(lower(coalesce(a.name, '')), lower($3))
        )::float8 DESC, t.posted_on DESC, t.id DESC
        LIMIT 21`;
      await explainQuery(
        'finance text search — current schema (100k rows, "coffee")',
        financeExplainSql,
        [userId, '%coffee%', 'coffee'],
      );
      const countSql = `SELECT count(*) FROM app.finance_transactions t
        INNER JOIN app.finance_accounts a ON a.id = t.account_id
        LEFT JOIN app.finance_categories c ON c.id = t.category_id
        WHERE t.user_id = $1
          AND (
            lower(t.description) LIKE lower($2)
            OR lower(t.merchant_name) LIKE lower($2)
            OR lower(c.name) LIKE lower($2)
            OR lower(a.name) LIKE lower($2)
            OR lower(t.description) % lower($3)
            OR lower(t.merchant_name) % lower($3)
            OR lower(c.name) % lower($3)
            OR lower(a.name) % lower($3)
          )`;
      await explainQuery('finance text search count query (100k rows, "coffee")', countSql, [
        userId,
        '%coffee%',
        'coffee',
      ]);

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `CREATE INDEX bench_rest_tmp_finance_description_trgm
           ON app.finance_transactions USING gin (lower(description) gin_trgm_ops)`,
        );
        await client.query('ANALYZE app.finance_transactions');
        const transactionalClient = {
          query: (text: string, values: unknown[]) => client.query(text, values),
        };
        await explainQuery(
          'finance text search — inside rolled-back tx with non-partial description trigram index',
          financeExplainSql,
          [userId, '%coffee%', 'coffee'],
          transactionalClient,
        );
        await explainQuery(
          'finance text search — rolled-back tx, selective description trigram predicate (proves temp index is usable)',
          `SELECT count(*)
           FROM app.finance_transactions t
           WHERE lower(t.description) LIKE $1`,
          ['%purchase 99999%'],
          transactionalClient,
        );
      } finally {
        await client.query('ROLLBACK').catch(() => {});
        client.release();
      }
    } finally {
      await dropUser(userId);
    }
  });

  it('notes search at 10k', async () => {
    const userId = await makeUser('notes');
    try {
      await pool.query(
        `INSERT INTO app.notes (owner_userid, kind, title, content, excerpt, createdat, updatedat)
         SELECT $1, 'note',
                CASE WHEN g % 100 = 0 THEN 'Quarterly budget review ' || g::text
                     ELSE 'Random note ' || g::text END,
                CASE WHEN g % 100 = 0 THEN 'Notes about the quarterly budget planning session number ' || g::text
                     ELSE 'Unrelated content lorem ipsum dolor sit amet ' || md5(g::text) END,
                NULL,
                now() - (g || ' minutes')::interval,
                now() - (g || ' minutes')::interval
         FROM generate_series(1, 10000) g`,
        [userId],
      );
      await pool.query('ANALYZE app.notes');
      const notes = new NoteService();
      await runBench(
        'notes search (10k notes, "quarterly budget")',
        'notes',
        () => notes.searchNotes(userId, { query: 'quarterly budget', limit: 20 }),
        { iterations: 10, warmup: 2 },
      );
      await explainQuery(
        'notes search — current schema (10k rows, "quarterly budget")',
        `SELECT id, title, excerpt, updatedat
         FROM app.notes
         WHERE owner_userid = $1
           AND (title ILIKE $2 OR content ILIKE $2)
           AND kind = 'note'
         ORDER BY updatedat DESC, id DESC
         LIMIT 11`,
        [userId, '%quarterly budget%'],
      );
    } finally {
      await dropUser(userId);
    }
  });

  it('DB pool of 10 vs 25 under 50 concurrent list queries', async () => {
    const userId = await makeUser('pool');
    try {
      await pool.query(
        `INSERT INTO app.possessions (id, owner_userid, name, possession_type, status)
         SELECT md5($1 || ':poss:' || g::text)::uuid,
                $1, 'Pool Possession ' || g::text, 'electronics', 'owned'
         FROM generate_series(1, 200) g`,
        [userId],
      );
      const { Pool } = pg;
      for (const max of [10, 25]) {
        const separatePool = new Pool({ connectionString: TEST_DATABASE_URL, max });
        const state: SqlState = { enabled: false, count: 0, sqlMs: 0, delayMs: 0 };
        instrumentPool(separatePool, state);
        const handle = new kyselyModule.Kysely({
          dialect: new kyselyModule.PostgresDialect({ pool: separatePool }),
          plugins: [new kyselyModule.CamelCasePlugin()],
        });
        try {
          const runBatch = async () => {
            await Promise.all(
              Array.from({ length: 50 }, () =>
                PossessionRepository.list(handle, { userId, limit: 20 }),
              ),
            );
          };
          const counted = await countStatements(runBatch, state);
          const normal = await timeRuns(runBatch, {
            iterations: 10,
            warmup: 2,
            state,
          });
          const delayed = await timeRuns(runBatch, {
            iterations: 5,
            warmup: 1,
            delayMs: 2,
            state,
          });
          const row: BenchRow = {
            name: `DB pool max=${max} — 50 concurrent list queries`,
            group: 'pool',
            statements: counted.statements,
            sqlMsInCountCall: Number(counted.sqlMs.toFixed(3)),
            ...normal,
            injectedDelayMs: 2,
            injectedIterations: delayed.iterations,
            injectedP50Ms: delayed.p50Ms,
            injectedP95Ms: delayed.p95Ms,
            linear2msMs: Number((counted.statements * 2).toFixed(1)),
            notes:
              'batch wall time; dedicated pg pool per size; same real PossessionRepository.list query',
          };
          rows.push(row);
          console.log(
            `[bench-rest] ${row.name.padEnd(58)} stmts=${String(row.statements).padStart(4)}  p50=${row.p50Ms.toFixed(2)}ms  p95=${row.p95Ms.toFixed(2)}ms  inject2ms p50=${delayed.p50Ms}ms p95=${delayed.p95Ms}ms`,
          );
        } finally {
          await separatePool.end();
        }
      }
    } finally {
      await dropUser(userId);
    }
  });

  it('per-request middleware cost (auth getSession, rate limiter)', async () => {
    const userId = await makeUser('auth');
    try {
      const token = `${randomUUID().replace(/-/g, '')}${randomUUID().replace(/-/g, '')}`;
      await pool.query(
        `INSERT INTO session (id, "expiresAt", token, "userId", "createdAt", "updatedAt")
         VALUES ($1, now() + interval '1 day', $2, $3, now(), now())`,
        [randomUUID(), token, userId],
      );
      const secret = process.env.BETTER_AUTH_SECRET!;
      const signature = createHmac('sha256', secret).update(token).digest('base64');
      const cookieValue = encodeURIComponent(`${token}.${signature}`);
      const secure = (process.env.API_URL ?? 'https://api.hominem.localhost').startsWith(
        'https://',
      );
      const cookieNames = secure
        ? ['__Secure-better-auth.session_token', 'better-auth.session_token']
        : ['better-auth.session_token', '__Secure-better-auth.session_token'];
      let activeCookie = '';
      for (const name of cookieNames) {
        const candidate = `${name}=${cookieValue}`;
        const session = await betterAuthServer.api.getSession({
          headers: new Headers({ cookie: candidate }),
        });
        if (session?.user?.id === userId) {
          activeCookie = candidate;
          break;
        }
      }
      if (!activeCookie) throw new Error('Bench auth session cookie was not accepted');

      const noopApp = new Hono().get('/me', (c) => c.text('ok'));
      const authApp = new Hono();
      authApp.use('*', createAuthMiddleware(betterAuthServer));
      authApp.get('/me', (c) => c.json({ userId: c.get('auth')?.userId ?? null }));

      await runBench(
        'middleware: Hono no-op baseline',
        'middleware',
        () => noopApp.request('http://bench.local/me'),
        { iterations: 50, warmup: 5, notes: 'plain Hono request + text response' },
      );
      await runBench(
        'middleware: auth getSession (no cookie)',
        'middleware',
        () => betterAuthServer.api.getSession({ headers: new Headers() }),
        { iterations: 50, warmup: 5 },
      );
      await runBench(
        'middleware: auth getSession (DB-backed session)',
        'middleware',
        () =>
          betterAuthServer.api.getSession({
            headers: new Headers({ cookie: activeCookie }),
          }),
        { iterations: 30, warmup: 3, notes: 'cookie cache absent; hits Better Auth session query' },
      );
      await runBench(
        'middleware: auth middleware (valid session)',
        'middleware',
        () => authApp.request('http://bench.local/me', { headers: { cookie: activeCookie } }),
        { iterations: 30, warmup: 3, notes: 'full Hono request through createAuthMiddleware' },
      );

      let redisUp = true;
      try {
        await redis.ping();
      } catch {
        redisUp = false;
      }
      if (redisUp) {
        const makeRateApp = (
          counter: Parameters<typeof rateLimit>[0]['counter'],
          failClosed = false,
        ) => {
          const app = new Hono();
          app.use(
            '*',
            rateLimit({
              bucket: 'bench-rest',
              limit: 1_000_000,
              windowSec: 60,
              counter,
              failClosed,
            }),
          );
          app.get('/x', (c) => c.text('ok'));
          return app;
        };
        const rateApp = makeRateApp(redisCounter);
        await runBench(
          'middleware: rate limiter (Redis up)',
          'middleware',
          () =>
            rateApp.request('http://bench.local/x', {
              headers: { 'fly-client-ip': '203.0.113.77' },
            }),
          { iterations: 50, warmup: 5, notes: 'Hono request + redis eval round trip' },
        );

        const unreachableRedis = await retryWithConnect('redis://127.0.0.1:1', {
          maxRetriesPerRequest: null,
          family: 0,
          retryStrategy: () => 200,
        });
        unreachableRedis.on('error', () => {});
        void unreachableRedis.connect().catch(() => {});
        const incrementScript = `
          local count = redis.call('INCR', KEYS[1])
          if count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
          return count
        `;
        const unreachableCounter = async (key: string, windowSec: number) => {
          let timer: ReturnType<typeof setTimeout> | undefined;
          try {
            const timeout = new Promise<never>((_, reject) => {
              timer = setTimeout(() => reject(new Error('rate limit redis timeout')), 1000);
            });
            return Number(
              await Promise.race([
                unreachableRedis.eval(incrementScript, 1, key, String(windowSec)),
                timeout,
              ]),
            );
          } finally {
            clearTimeout(timer);
          }
        };
        const unreachableApp = makeRateApp(unreachableCounter, true);
        await runBench(
          'middleware: rate limiter (Redis unreachable)',
          'middleware',
          () =>
            unreachableApp.request('http://bench.local/x', {
              headers: { 'fly-client-ip': '203.0.113.79' },
            }),
          {
            iterations: 3,
            warmup: 1,
            notes:
              'fail-closed bucket returns 503 after the production 1000ms Promise.race timeout',
          },
        );
        unreachableRedis.disconnect();
      } else {
        console.warn('[bench-rest] local Redis was unreachable; skipped Redis rate limiter rows');
      }
      redis.disconnect();
    } finally {
      await dropUser(userId);
    }
  });
});
