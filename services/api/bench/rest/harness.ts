/**
 * Measurement harness for the REST/DB performance benchmarks.
 *
 * Everything in `bench/rest` is throwaway measurement code: it patches the shared pg pool in
 * this process to count SQL statements and optionally inject per-query latency, but never
 * changes production source, migrations or database settings. Every row uses a synthetic
 * `bench-rest-<runId>-*` user id and is deleted before the suite finishes.
 */
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

import { pool } from '@hominem/db/core';
import type { Pool, PoolClient } from 'pg';

export const runId = randomBytes(4).toString('hex');

export interface SqlState {
  enabled: boolean;
  count: number;
  sqlMs: number;
  delayMs: number;
}

export const pgState: SqlState = { enabled: false, count: 0, sqlMs: 0, delayMs: 0 };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Wraps a pg Pool's `connect()` so every query on every leased client is counted and can be
 * delayed. Kysely's PostgresDialect always goes through `pool.connect()`, so this observes the
 * real application queries (including BEGIN/COMMIT issued through the transaction driver).
 */
export function instrumentPool(target: Pool, state: SqlState): void {
  const patched = new WeakSet<object>();
  const originalConnect = target.connect.bind(target);

  const wrapClient = (client: PoolClient): PoolClient => {
    if (typeof client !== 'object' || client === null || patched.has(client)) return client;
    patched.add(client);
    const originalQuery = client.query.bind(client);
    Reflect.set(client, 'query', async (...queryArgs: unknown[]) => {
      if (state.delayMs > 0) await sleep(state.delayMs);
      const started = performance.now();
      try {
        return await Reflect.apply(originalQuery, client, queryArgs);
      } finally {
        if (state.enabled) {
          state.count += 1;
          state.sqlMs += performance.now() - started;
        }
      }
    });
    return client;
  };

  Reflect.set(target, 'connect', (...args: unknown[]) => {
    const callback = args.at(-1);
    if (typeof callback === 'function') {
      return Reflect.apply(originalConnect, target, [
        ...args.slice(0, -1),
        (error: unknown, client: PoolClient, release: unknown) => {
          if (error) return callback(error);
          return callback(null, wrapClient(client), release);
        },
      ]);
    }
    const pending = Reflect.apply(originalConnect, target, args);
    return pending.then(wrapClient);
  });
}

instrumentPool(pool, pgState);

export interface TimingStats {
  iterations: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  minMs: number;
  maxMs: number;
}

export function stats(samples: number[]): TimingStats {
  const sorted = [...samples].sort((a, b) => a - b);
  const n = sorted.length;
  const percentile = (p: number) =>
    sorted[Math.min(n - 1, Math.max(0, Math.ceil((p / 100) * n) - 1))]!;
  const round = (value: number) => Number(value.toFixed(3));
  return {
    iterations: n,
    meanMs: round(sorted.reduce((sum, value) => sum + value, 0) / n),
    p50Ms: round(percentile(50)),
    p95Ms: round(percentile(95)),
    minMs: round(sorted[0]!),
    maxMs: round(sorted[n - 1]!),
  };
}

export async function timeRuns(
  fn: () => unknown,
  options: { iterations: number; warmup?: number; delayMs?: number; state?: SqlState },
): Promise<TimingStats> {
  const state = options.state ?? pgState;
  const warmup = options.warmup ?? 2;
  for (let index = 0; index < warmup; index += 1) await fn();
  const samples: number[] = [];
  const previousDelay = state.delayMs;
  state.delayMs = options.delayMs ?? 0;
  try {
    for (let index = 0; index < options.iterations; index += 1) {
      const started = performance.now();
      await fn();
      samples.push(performance.now() - started);
    }
  } finally {
    state.delayMs = previousDelay;
  }
  return stats(samples);
}

export async function countStatements(
  fn: () => unknown,
  state: SqlState = pgState,
): Promise<{ result: unknown; statements: number; sqlMs: number }> {
  const previousEnabled = state.enabled;
  state.enabled = true;
  state.count = 0;
  state.sqlMs = 0;
  try {
    const result = await fn();
    return { result, statements: state.count, sqlMs: Number(state.sqlMs.toFixed(3)) };
  } finally {
    state.enabled = previousEnabled;
  }
}

export interface BenchRow {
  name: string;
  group: string;
  statements: number;
  sqlMsInCountCall: number;
  iterations: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  minMs: number;
  maxMs: number;
  payloadBytes?: number;
  injectedDelayMs?: number;
  injectedIterations?: number;
  injectedP50Ms?: number;
  injectedP95Ms?: number;
  linear2msMs: number;
  notes?: string;
}

export const rows: BenchRow[] = [];

export interface ExplainResult {
  name: string;
  executionMs: number;
  planningMs: number;
  sharedHitBlocks: number;
  sharedReadBlocks: number;
  topNode: string;
  scanNodes: string[];
  indexes: string[];
  planText: string;
}

export const explains: ExplainResult[] = [];

export async function runBench(
  name: string,
  group: string,
  fn: () => unknown,
  options: {
    iterations?: number;
    warmup?: number;
    payload?: (result: unknown) => number;
    injectDelay?: boolean | { iterations?: number };
    notes?: string;
  } = {},
): Promise<BenchRow> {
  const iterations = options.iterations ?? 10;
  const warmup = options.warmup ?? 2;
  const counted = await countStatements(fn);
  const payloadBytes = options.payload ? options.payload(counted.result) : undefined;
  const normal = await timeRuns(fn, { iterations, warmup });
  let injected: { iterations: number; p50Ms: number; p95Ms: number } | undefined;
  if (options.injectDelay) {
    const injectedIterations =
      typeof options.injectDelay === 'object' ? (options.injectDelay.iterations ?? 3) : 3;
    const injectedStats = await timeRuns(fn, {
      iterations: injectedIterations,
      warmup: 1,
      delayMs: 2,
    });
    injected = {
      iterations: injectedStats.iterations,
      p50Ms: injectedStats.p50Ms,
      p95Ms: injectedStats.p95Ms,
    };
  }
  const row: BenchRow = {
    name,
    group,
    statements: counted.statements,
    sqlMsInCountCall: counted.sqlMs,
    ...normal,
    ...(payloadBytes !== undefined ? { payloadBytes } : {}),
    ...(injected
      ? {
          injectedDelayMs: 2,
          injectedIterations: injected.iterations,
          injectedP50Ms: injected.p50Ms,
          injectedP95Ms: injected.p95Ms,
        }
      : {}),
    linear2msMs: Number((counted.statements * 2).toFixed(1)),
    ...(options.notes ? { notes: options.notes } : {}),
  };
  rows.push(row);
  const injectedLabel = injected
    ? `  inject2ms p50=${injected.p50Ms}ms p95=${injected.p95Ms}ms`
    : '';
  const payloadLabel = payloadBytes !== undefined ? `  payload=${payloadBytes}B` : '';
  console.log(
    `[bench-rest] ${name.padEnd(58)} stmts=${String(row.statements).padStart(4)}  p50=${row.p50Ms.toFixed(2)}ms  p95=${row.p95Ms.toFixed(2)}ms${injectedLabel}${payloadLabel}`,
  );
  return row;
}

export async function seedUser(label: string): Promise<string> {
  const id = `bench-rest-${runId}-${label}`;
  await pool.query(
    `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, $2, $3, true)`,
    [id, `Bench Rest ${label}`, `${id}@bench.rest.test`],
  );
  return id;
}

export async function cleanupUsers(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await pool.query(`DELETE FROM "user" WHERE id = ANY($1)`, [ids]);
}

export function writeResults(): void {
  if (!process.env.BENCH_OUT) return;
  writeFileSync(process.env.BENCH_OUT, JSON.stringify({ rows, explains }));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export async function explainQuery(
  name: string,
  sqlText: string,
  values: unknown[],
  runner?: {
    query: (text: string, values: unknown[]) => Promise<{ rows: { 'QUERY PLAN'?: unknown }[] }>;
  },
): Promise<ExplainResult> {
  const explainSql = `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sqlText}`;
  const result = runner
    ? await runner.query(explainSql, values)
    : await pool.query<{ 'QUERY PLAN'?: unknown }>(explainSql, values);
  const raw = result.rows[0]?.['QUERY PLAN'];
  const parsedJson: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!Array.isArray(parsedJson)) throw new Error('EXPLAIN returned no plan array');
  const parsed = parsedJson;
  const root = parsed[0];
  if (!isRecord(root) || !isRecord(root.Plan)) throw new Error('EXPLAIN returned no plan root');
  const plan = root.Plan;
  const scans: string[] = [];
  const indexes: string[] = [];
  const walk = (node: Record<string, unknown>) => {
    const nodeType = String(node['Node Type'] ?? '');
    const relation = node['Relation Name'] ? `(${String(node['Relation Name'])})` : '';
    if (nodeType.includes('Scan')) scans.push(`${nodeType}${relation}`);
    if (typeof node['Index Name'] === 'string') indexes.push(node['Index Name']);
    const children = Array.isArray(node['Plans']) ? node['Plans'] : [];
    for (const child of children) {
      if (isRecord(child)) walk(child);
    }
  };
  walk(plan);
  const planText = JSON.stringify(parsed, null, 2);
  const output: ExplainResult = {
    name,
    executionMs: Number(root['Execution Time'] ?? plan['Execution Time'] ?? 0),
    planningMs: Number(root['Planning Time'] ?? 0),
    sharedHitBlocks: Number(plan['Shared Hit Blocks'] ?? 0),
    sharedReadBlocks: Number(plan['Shared Read Blocks'] ?? 0),
    topNode: String(plan['Node Type'] ?? 'unknown'),
    scanNodes: scans,
    indexes,
    planText,
  };
  explains.push(output);
  console.log(
    `[explain] ${name}: exec=${output.executionMs}ms plan=${output.planningMs}ms top=${output.topNode} scans=${scans.join(',')} indexes=${indexes.join(',') || 'none'}`,
  );
  return output;
}
