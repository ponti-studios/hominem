/**
 * Server-side chat turn benchmarks. Runs only against the local TEST Postgres (port 4433) and
 * Redis database 11, with scripted providers. Writes JSON to `$BENCH_OUT` when set.
 *
 *   just bench chat
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

import type { ChatFunctionTool, ChatStreamChunk } from '@hominem/ai';
import type { GenerationEvent, GenerationHistoryEventPayload } from '@hominem/chat';
import { TEST_DATABASE_URL } from '@hominem/db/test/database-url';
import pg from 'pg';

import type { ChatGenerationDependencies } from '../../src/chat/chat-generation-types';
import type { AppContext } from '../../src/rpc/middleware/auth';

// Always the local test stores, whatever the shell has exported.
Object.assign(process.env, {
  ENV: 'scripted',
  NODE_ENV: 'test',
  DATABASE_URL: TEST_DATABASE_URL,
  REDIS_URL: 'redis://localhost:6379/11',
  BETTER_AUTH_SECRET: 'ci-test-better-auth-secret-32-characters',
  OPENROUTER_API_KEY: 'bench-key',
  RESEND_API_KEY: 'bench-key',
  RESEND_FROM_EMAIL: 'test@example.com',
  RESEND_FROM_NAME: 'Bench',
  BILLING_TASTER_CHAT_MESSAGES: '100000',
});

const databaseUrl = TEST_DATABASE_URL;
const redisUrl = process.env.REDIS_URL ?? '';
const dbUrl = new URL(databaseUrl);
if (!['127.0.0.1', 'localhost'].includes(dbUrl.hostname) || dbUrl.port !== '4433') {
  throw new Error(
    `Refusing to run chat bench outside the local TEST Postgres (port 4433): ${databaseUrl}`,
  );
}
const redisDbIndex = new URL(redisUrl).pathname.replace(/^\//, '');
if (!redisDbIndex || redisDbIndex === '0') {
  throw new Error(`Refusing to run chat bench on Redis database 0: ${redisUrl}`);
}

type Phase = string;
type QueryRecord = {
  phase: Phase;
  sql: string;
  startedAt: number;
  queryStartedAt: number;
  endedAt: number;
  durationMs: number;
};

const phaseStore = new AsyncLocalStorage<Phase>();
let queryLog: QueryRecord[] | null = null;
let injectedDbDelayMs = 0;

function normalizeSql(sql: string): string {
  return sql.replace(/\s+/g, ' ').trim();
}

function sqlLabel(sql: string): string {
  const normalized = normalizeSql(sql);
  return normalized.length > 240 ? `${normalized.slice(0, 237)}...` : normalized;
}

const originalClientQuery = pg.Client.prototype.query;

// Intercept every pg Client query (Kysely pool clients and the dedicated
// LISTEN client alike) for statement counts, phase attribution and latency injection.
Reflect.set(pg.Client.prototype, 'query', function (this: pg.Client, ...args: unknown[]) {
  if (typeof args[args.length - 1] === 'function') {
    return Reflect.apply(originalClientQuery, this, args);
  }
  const config = args[0];
  const rawSql =
    typeof config === 'string'
      ? config
      : config && typeof config === 'object' && 'text' in config
        ? String(config.text)
        : '';
  const normalized = normalizeSql(rawSql);
  if (!queryLog && injectedDbDelayMs === 0) {
    return Reflect.apply(originalClientQuery, this, args);
  }
  const phase =
    phaseStore.getStore() ??
    (/^(begin|commit|rollback|savepoint|release)\b/i.test(normalized) ? 'tx' : 'raw');
  const entry: QueryRecord = {
    phase,
    sql: normalized,
    startedAt: performance.now(),
    queryStartedAt: 0,
    endedAt: 0,
    durationMs: 0,
  };
  queryLog?.push(entry);
  const execute = async (): Promise<unknown> => {
    if (injectedDbDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, injectedDbDelayMs));
    }
    entry.queryStartedAt = performance.now();
    try {
      return await Reflect.apply(originalClientQuery, this, args);
    } finally {
      entry.endedAt = performance.now();
      entry.durationMs = entry.endedAt - entry.queryStartedAt;
      if (normalized.toUpperCase() === 'COMMIT' && committedInTransaction) {
        committedInTransaction = false;
        lastCommittedDurableAt = entry.endedAt;
      }
    }
  };
  return execute();
});

let committedInTransaction = false;
let lastCommittedDurableAt = 0;

function startCapture(): QueryRecord[] {
  const log: QueryRecord[] = [];
  queryLog = log;
  return log;
}

function stopCapture(): void {
  queryLog = null;
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0]!;
  const index = (sorted.length - 1) * p;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  const weight = index - lower;
  return sorted[lower]! * (1 - weight) + sorted[upper]! * weight;
}

function stats(values: readonly number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    n: sorted.length,
    p50: Number(percentile(sorted, 0.5).toFixed(2)),
    p95: Number(percentile(sorted, 0.95).toFixed(2)),
    min: Number((sorted[0] ?? 0).toFixed(2)),
    max: Number((sorted.at(-1) ?? 0).toFixed(2)),
  };
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (!ms) return Promise.resolve();
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

type CaptureContext = {
  log: QueryRecord[];
  stop: () => void;
};

function beginCapture(): CaptureContext {
  const log = startCapture();
  return { log, stop: stopCapture };
}

function toolName(tool: unknown): string {
  if (!tool || typeof tool !== 'object' || !('function' in tool)) return '';
  const fn = tool.function;
  if (!fn || typeof fn !== 'object' || !('name' in fn) || typeof fn.name !== 'string') return '';
  return fn.name;
}

function printStats(label: string, values: readonly number[], unit = 'ms'): void {
  const s = stats(values);
  console.log(
    `${label}: p50 ${s.p50}${unit}, p95 ${s.p95}${unit}, min ${s.min}${unit}, max ${s.max}${unit} (n=${s.n})`,
  );
}

type Section = { lines: string[]; tables: (readonly Record<string, unknown>[])[] };
const sections: Record<string, Section> = {};
let section: Section | undefined;

// Everything printed under a `=== title ===` heading is also kept for the JSON report.
const print = console.log;
console.log = (...args: unknown[]) => {
  const line = args.map(String).join(' ');
  const title = /^\n?=== (.+) ===$/.exec(line)?.[1];
  if (title) section = sections[title] = { lines: [], tables: [] };
  else if (!/^\[\d{4}-/.test(line)) section?.lines.push(line);
  print(...args);
};

function printTable(rows: readonly Record<string, unknown>[]): void {
  section?.tables.push(rows);
  if (rows.length === 0) return;
  const columns = Object.keys(rows[0]!);
  const widths = columns.map((column) =>
    Math.max(column.length, ...rows.map((row) => String(row[column] ?? '').length)),
  );
  console.log(columns.map((column, i) => column.padEnd(widths[i]!)).join('  '));
  for (const row of rows) {
    console.log(
      columns.map((column, i) => String(row[column] ?? '').padEnd(widths[i]!)).join('  '),
    );
  }
}

async function main() {
  // Dynamic imports so the env checks above run before any module opens a pool.
  const dbCore = await import('@hominem/db/core');
  const chatsDb = await import('@hominem/db/chats');
  const aiDb = await import('@hominem/db/ai');
  const billingDb = await import('@hominem/db/billing');
  const chat = await import('@hominem/chat');
  const chatServer = await import('@hominem/chat/server');
  const { Hono } = await import('hono');
  const { createChatGenerationService } = await import('../../src/chat/chat-generation.service');
  const { apiErrorHandler } = await import('../../src/rpc/middleware/error');
  const generationRoutes = await import('../../src/rpc/routes/chats.$chatId.generation');
  const { everydayChatTools } = await import('../../src/mcp/chat-tool-adapter');
  const { OpenRouterChatModel } = await import('../../src/chat/chat-generation-provider');
  const { formatUserContentWithContext, buildMessages } =
    await import('../../src/chat/chat-generation-input');
  const { buildChatSystemPrompt } = await import('../../src/chat/chat-prompts');
  const { listChatMessages } = await import('../../src/application/chats.service');
  const { toChatMessageDtos } = await import('../../src/application/chats.mapper');
  const { ChatsMessagesQuerySchema } = await import('../../src/schemas/chats.schema');
  const { ChatGenerationStore } = await import('../../src/chat/chat-generation-store');
  const { reduceGeneration } =
    await import('../../../../packages/chat/src/generation-machine/index');

  const { db, authDb, pool } = dbCore;
  const { ChatRepository, ChatGenerationRepository } = chatsDb;
  const { AIUsageEventRepository } = aiDb;
  const { BillingRepository } = billingDb;
  const { redis } = await import('@hominem/queues');

  function wrapRepository(repo: object, name: string): void {
    for (const key of Object.keys(repo)) {
      const original = Reflect.get(repo, key);
      if (typeof original !== 'function') continue;
      Reflect.set(repo, key, function (this: unknown, ...args: unknown[]) {
        return phaseStore.run(`${name}.${key}`, () => Reflect.apply(original, this, args));
      });
    }
  }
  wrapRepository(ChatRepository, 'ChatRepository');
  wrapRepository(ChatGenerationRepository, 'ChatGenerationRepository');
  wrapRepository(chatsDb.ChatGenerationEffectsRepository, 'ChatGenerationEffectsRepository');
  wrapRepository(AIUsageEventRepository, 'AIUsageEventRepository');
  wrapRepository(BillingRepository, 'BillingRepository');

  // Detect when appendEvents persists generation.committed inside the transaction;
  // the next COMMIT is the point at which the committed event is durable.
  const originalAppendEvents = ChatGenerationRepository.appendEvents;
  ChatGenerationRepository.appendEvents = async function (...args) {
    const events = await originalAppendEvents.apply(this, args);
    if (events.some((event) => event.type === 'generation.committed')) {
      committedInTransaction = true;
    }
    return events;
  };

  const userId = randomUUID();
  const user = {
    id: userId,
    email: `${userId}@chat-bench.test`,
    name: 'Chat Bench User',
    emailVerified: true,
    image: null,
    isAdmin: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  await authDb
    .insertInto('user')
    .values({ id: userId, name: user.name, email: user.email })
    .execute();

  const everyday = await everydayChatTools();
  const dummyTool: ChatFunctionTool = {
    type: 'function',
    function: {
      name: 'bench_dummy_tool',
      description: 'discard speculative reply',
      parameters: {},
    },
  };

  type StreamCall = { start: number; end?: number; aborted: boolean };
  type StreamConfig = {
    chunkCount?: number;
    text?: string;
    firstDelayMs?: number;
    interChunkDelayMs?: number;
    includeUsage?: boolean;
  };
  function makeStream(config: StreamConfig) {
    const calls: StreamCall[] = [];
    const streamChat: NonNullable<ChatGenerationDependencies['streamChat']> = (
      _request,
      options,
    ) => {
      const call: StreamCall = { start: performance.now(), aborted: false };
      calls.push(call);
      const signal = options?.signal;
      signal?.addEventListener(
        'abort',
        () => {
          call.aborted = true;
        },
        { once: true },
      );
      return (async function* (): AsyncGenerator<ChatStreamChunk> {
        try {
          if (config.firstDelayMs) await delay(config.firstDelayMs, signal);
          if (signal?.aborted) return;
          const count = config.chunkCount ?? 1;
          for (let index = 0; index < count; index += 1) {
            if (signal?.aborted) return;
            const last = index === count - 1;
            yield {
              id: `bench-chunk-${index}`,
              object: 'chat.completion.chunk',
              created: 0,
              model: 'scripted-model',
              ...(last && config.includeUsage !== false
                ? { usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2, cost: 0 } }
                : {}),
              choices: [
                {
                  index: 0,
                  delta: { content: config.text ?? 'Hello from bench' },
                  finishReason: last ? 'stop' : null,
                },
              ],
            };
            if (!last && config.interChunkDelayMs) {
              await delay(config.interChunkDelayMs, signal);
            }
          }
        } finally {
          call.end = performance.now();
        }
      })();
    };
    return { streamChat, calls, reset: () => (calls.length = 0) };
  }

  type PlanState = {
    delayMs: number;
    tools: ChatFunctionTool[];
    requiresWebSearch?: boolean;
  };
  function makePlanState(overrides: Partial<PlanState> = {}): PlanState {
    return { delayMs: 0, tools: everyday, ...overrides };
  }
  function makePlanChatTools(
    state: PlanState,
  ): NonNullable<ChatGenerationDependencies['planChatTools']> {
    return async () => {
      if (state.delayMs) await delay(state.delayMs);
      return {
        capabilities: [],
        requiresLookup: false,
        tools: state.tools,
        steps: state.tools.map((tool) => ({
          tool: toolName(tool),
          purpose: 'bench',
          dependsOn: [],
        })),
        usage: null,
        ...(state.requiresWebSearch ? { requiresWebSearch: true } : {}),
      };
    };
  }

  type BenchApp = {
    request: (path: string, init?: RequestInit) => Response | Promise<Response>;
  };

  function createBenchApp(options: {
    stream: ReturnType<typeof makeStream>;
    planState: PlanState;
    speculativeReply?: boolean;
  }): BenchApp {
    const service = createChatGenerationService({
      streamChat: options.stream.streamChat,
      planChatTools: makePlanChatTools(options.planState),
      speculativeReply: options.speculativeReply ?? false,
      embeddingQueue: { add: async () => undefined },
    });
    const app = new Hono<AppContext>()
      .onError(apiErrorHandler)
      .use('*', async (c, next) => {
        c.set('auth', { user, userId, credential: 'session', scopes: [] });
        await next();
      })
      .route('/api/chats/start-stream', generationRoutes.createChatStartGenerationRoute(service))
      .route('/api/chats/:id', generationRoutes.createChatGenerationRoutes(service));
    return app;
  }

  type TimedTurn = {
    requestStart: number;
    headersAt: number;
    firstByteAt: number | null;
    firstTextDeltaAt: number | null;
    committedAt: number | null;
    doneAt: number;
  };

  async function readTimed(response: Response, requestStart: number): Promise<TimedTurn> {
    if (!response.body) throw new Error('Response has no body');
    const headersAt = performance.now();
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let firstByteAt: number | null = null;
    let firstTextDeltaAt: number | null = null;
    let committedAt: number | null = null;
    let doneAt = performance.now();
    for (;;) {
      const step = await reader.read();
      const now = performance.now();
      if (step.done) {
        doneAt = now;
        break;
      }
      if (firstByteAt === null) firstByteAt = now;
      buffer += decoder.decode(step.value, { stream: true });
      let newline = buffer.indexOf('\n');
      while (newline !== -1) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (line.startsWith('data: ') && line !== 'data: [DONE]') {
          const event: { payload?: { type?: string } } = JSON.parse(line.slice('data: '.length));
          if (event.payload?.type === 'text-delta' && firstTextDeltaAt === null) {
            firstTextDeltaAt = now;
          }
          if (event.payload?.type === 'generation.committed' && committedAt === null) {
            committedAt = now;
          }
        }
        newline = buffer.indexOf('\n');
      }
    }
    return {
      requestStart,
      headersAt,
      firstByteAt,
      firstTextDeltaAt,
      committedAt,
      doneAt,
    };
  }

  async function runTurn(
    app: ReturnType<typeof createBenchApp>,
    path: string,
    body: Record<string, unknown>,
  ): Promise<TimedTurn> {
    const requestStart = performance.now();
    const response = await app.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (response.status !== 200) {
      const text = await response.text();
      throw new Error(`Chat request failed (${response.status}): ${text}`);
    }
    return readTimed(response, requestStart);
  }

  async function newChat(title = 'Bench chat') {
    return ChatRepository.create(db, { userId, title });
  }

  console.log('=== environment ===');
  console.log(
    JSON.stringify({
      database: `${dbUrl.hostname}:${dbUrl.port}${dbUrl.pathname}`,
      redisDbIndex,
      node: process.version,
      platform: process.platform,
    }),
  );

  try {
    // ---------------------------------------------------------------
    // 1. SQL statements and time per phase, up to first provider call
    // ---------------------------------------------------------------
    console.log('\n=== 1. SQL statements / time per phase up to first provider request ===');
    for (const kind of ['sendMessage', 'startMessage'] as const) {
      const stream = makeStream({ chunkCount: 1 });
      const planState = makePlanState();
      const app = createBenchApp({ stream, planState });
      const perRun: {
        totalCount: number;
        totalDurationMs: number;
        preProviderMs: number;
        preProviderQueries: number;
        phaseCounts: Map<string, number>;
        phaseDurations: Map<string, number>;
        preProviderTrace: QueryRecord[];
      }[] = [];
      const warmups = 3;
      const runs = 10;
      for (let run = 0; run < warmups + runs; run += 1) {
        const chat = kind === 'sendMessage' ? await newChat('Send bench') : undefined;
        stream.reset();
        const generationId = randomUUID();
        const capture = beginCapture();
        let result: TimedTurn;
        try {
          result = await runTurn(
            app,
            kind === 'sendMessage' ? `/api/chats/${chat!.id}/stream` : '/api/chats/start-stream',
            kind === 'sendMessage'
              ? { generationId, message: 'Hello there', fileIds: [] }
              : { generationId, title: 'Start bench', message: 'Hello there', fileIds: [] },
          );
        } finally {
          capture.stop();
        }
        const providerCall = stream.calls[0];
        if (!providerCall) throw new Error('Provider was never called');
        const log = capture.log;
        const preProvider = log.filter((entry) => entry.startedAt <= providerCall.start);
        if (run < warmups) continue;
        const phaseCounts = new Map<string, number>();
        const phaseDurations = new Map<string, number>();
        for (const entry of preProvider) {
          phaseCounts.set(entry.phase, (phaseCounts.get(entry.phase) ?? 0) + 1);
          phaseDurations.set(
            entry.phase,
            (phaseDurations.get(entry.phase) ?? 0) + entry.durationMs,
          );
        }
        perRun.push({
          totalCount: preProvider.length,
          totalDurationMs: preProvider.reduce((sum, entry) => sum + entry.durationMs, 0),
          preProviderMs: providerCall.start - result.requestStart,
          preProviderQueries: preProvider.length,
          phaseCounts,
          phaseDurations,
          preProviderTrace: preProvider,
        });
      }
      const counts = perRun.map((run) => run.totalCount);
      const sqlTimes = perRun.map((run) => run.totalDurationMs);
      const preProviderTimes = perRun.map((run) => run.preProviderMs);
      console.log(`\n-- ${kind} (plain, speculativeReply=false) --`);
      printStats('pre-provider wall time', preProviderTimes);
      console.log(
        `statements before first provider request: p50 ${stats(counts).p50}, p95 ${stats(counts).p95}, min ${stats(counts).min}, max ${stats(counts).max}`,
      );
      printStats('SQL execution time before provider', sqlTimes);
      const representative = perRun[0]!;
      const phaseRows = [...representative.phaseCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([phase, count]) => ({
          phase,
          count,
          p50Ms: stats(perRun.map((run) => run.phaseDurations.get(phase) ?? 0)).p50,
        }));
      printTable(phaseRows);
      console.log('\nSQL statements before first provider request (representative run):');
      const statementCounts = new Map<string, { phase: string; count: number; totalMs: number }>();
      for (const entry of representative.preProviderTrace) {
        const key = `${entry.phase}\u0000${entry.sql}`;
        const existing = statementCounts.get(key) ?? {
          phase: entry.phase,
          count: 0,
          totalMs: 0,
        };
        existing.count += 1;
        existing.totalMs += entry.durationMs;
        statementCounts.set(key, existing);
      }
      for (const [key, value] of statementCounts) {
        const sql = key.split('\u0000')[1]!;
        console.log(
          `  ${String(value.count).padStart(2)}x [${value.phase}] ${value.totalMs.toFixed(2)}ms :: ${sqlLabel(sql)}`,
        );
      }
    }

    // ---------------------------------------------------------------
    // 2. TTFT vs router latency, kept vs discarded speculative reply
    // ---------------------------------------------------------------
    console.log('\n=== 2. Time to first byte vs router latency (speculative kept/discarded) ===');
    {
      const stream = makeStream({ chunkCount: 1, text: 'Speculative reply', firstDelayMs: 150 });
      const planState = makePlanState();
      const app = createBenchApp({ stream, planState, speculativeReply: true });
      const rows: Record<string, unknown>[] = [];
      for (const mode of ['kept', 'discarded'] as const) {
        for (const routerLatencyMs of [0, 300, 800]) {
          planState.delayMs = routerLatencyMs;
          planState.tools = mode === 'kept' ? everyday : [...everyday, dummyTool];
          const firstByte: number[] = [];
          const firstText: number[] = [];
          const headers: number[] = [];
          const total: number[] = [];
          const providerCallsPerRun: number[] = [];
          for (let run = 0; run < 5; run += 1) {
            const chat = await newChat('TTFT bench');
            stream.reset();
            const generationId = randomUUID();
            const result = await runTurn(app, `/api/chats/${chat.id}/stream`, {
              generationId,
              message: 'Hello there',
              fileIds: [],
            });
            if (run === 0) continue;
            headers.push(result.headersAt - result.requestStart);
            firstByte.push((result.firstByteAt ?? result.doneAt) - result.requestStart);
            firstText.push((result.firstTextDeltaAt ?? result.doneAt) - result.requestStart);
            total.push(result.doneAt - result.requestStart);
            providerCallsPerRun.push(stream.calls.length);
          }
          rows.push({
            mode,
            routerMs: routerLatencyMs,
            headersP50Ms: stats(headers).p50,
            firstByteP50Ms: stats(firstByte).p50,
            firstTextP50Ms: stats(firstText).p50,
            firstTextP95Ms: stats(firstText).p95,
            totalP50Ms: stats(total).p50,
            providerCalls: stats(providerCallsPerRun).p50,
          });
        }
      }
      printTable(rows);
      console.log(
        'Note: provider first chunk delay is 150ms; headers/first byte include the full route prelude, first text also includes pre-provider DB work.',
      );
    }

    // ---------------------------------------------------------------
    // 3. DB latency injection sensitivity (plain sendMessage)
    // ---------------------------------------------------------------
    console.log('\n=== 3. Injected DB latency per query (plain sendMessage) ===');
    {
      const stream = makeStream({ chunkCount: 1 });
      const planState = makePlanState();
      const app = createBenchApp({ stream, planState });
      const rows: Record<string, unknown>[] = [];
      for (const dbDelayMs of [0, 5, 20]) {
        injectedDbDelayMs = dbDelayMs;
        const preProvider: number[] = [];
        const total: number[] = [];
        const preProviderQueryCounts: number[] = [];
        const totalQueryCounts: number[] = [];
        try {
          for (let run = 0; run < 2 + 8; run += 1) {
            const chat = await newChat('Latency bench');
            stream.reset();
            const generationId = randomUUID();
            const capture = beginCapture();
            let result: TimedTurn;
            try {
              result = await runTurn(app, `/api/chats/${chat.id}/stream`, {
                generationId,
                message: 'Hello there',
                fileIds: [],
              });
            } finally {
              capture.stop();
            }
            if (run < 2) continue;
            const providerCall = stream.calls[0]!;
            const preCount = capture.log.filter(
              (entry) => entry.startedAt <= providerCall.start,
            ).length;
            preProvider.push(providerCall.start - result.requestStart);
            total.push(result.doneAt - result.requestStart);
            preProviderQueryCounts.push(preCount);
            totalQueryCounts.push(capture.log.length);
          }
        } finally {
          injectedDbDelayMs = 0;
        }
        rows.push({
          dbDelayMs,
          preProviderP50Ms: stats(preProvider).p50,
          preProviderP95Ms: stats(preProvider).p95,
          totalP50Ms: stats(total).p50,
          totalP95Ms: stats(total).p95,
          preProviderQueries: stats(preProviderQueryCounts).p50,
          fullTurnQueries: stats(totalQueryCounts).p50,
        });
      }
      printTable(rows);
      console.log(
        'Delay is applied before every wire query including BEGIN/COMMIT on the pg client; queries can run concurrently where the code uses Promise.all.',
      );
    }

    // ---------------------------------------------------------------
    // 4. Cancel-poll queries per second of streaming
    // ---------------------------------------------------------------
    console.log('\n=== 4. Cancel-poll queries per second while streaming ===');
    {
      const stream = makeStream({
        chunkCount: 200,
        text: 'x',
        interChunkDelayMs: 10,
      });
      const planState = makePlanState();
      const app = createBenchApp({ stream, planState });
      const rows: Record<string, unknown>[] = [];
      for (let run = 0; run < 2; run += 1) {
        const chat = await newChat('Cancel poll bench');
        stream.reset();
        const generationId = randomUUID();
        const capture = beginCapture();
        try {
          await runTurn(app, `/api/chats/${chat.id}/stream`, {
            generationId,
            message: 'Hello there',
            fileIds: [],
          });
        } finally {
          capture.stop();
        }
        const providerCall = stream.calls[0]!;
        const streamingStart = providerCall.start;
        const streamingEnd = providerCall.end ?? streamingStart;
        const pollQueries = capture.log.filter(
          (entry) =>
            entry.phase === 'ChatRepository.getGenerationRunById' &&
            entry.startedAt >= streamingStart &&
            entry.startedAt <= streamingEnd,
        );
        const seconds = Math.max(1, streamingEnd - streamingStart) / 1000;
        rows.push({
          run,
          streamSeconds: Number(seconds.toFixed(2)),
          pollQueries: pollQueries.length,
          queriesPerSecond: Number((pollQueries.length / seconds).toFixed(2)),
          pollQueryP50Ms: stats(pollQueries.map((entry) => entry.durationMs)).p50,
        });
      }
      printTable(rows);
      console.log(
        `cancelPollMs=${chat.GENERATION_TIMING.cancelPollMs} (the interpreter checks at most once per interval, before yielding a provider chunk).`,
      );
    }

    // ---------------------------------------------------------------
    // 5. Post-commit tail: committed event durable -> stream close
    // ---------------------------------------------------------------
    console.log('\n=== 5. Post-commit tail (committed durable -> stream close) ===');
    {
      const stream = makeStream({ chunkCount: 1 });
      const planState = makePlanState();
      const app = createBenchApp({ stream, planState });
      const tails: number[] = [];
      const clientTails: number[] = [];
      const postCommitQueries: number[] = [];
      const postCommitQueryTimes: number[] = [];
      for (let run = 0; run < 2 + 12; run += 1) {
        stream.reset();
        committedInTransaction = false;
        lastCommittedDurableAt = 0;
        const generationId = randomUUID();
        const capture = beginCapture();
        let result: TimedTurn;
        try {
          result = await runTurn(app, '/api/chats/start-stream', {
            generationId,
            title: 'Post-commit bench',
            message: 'Hello there',
            fileIds: [],
          });
        } finally {
          capture.stop();
        }
        if (run < 2) continue;
        if (!lastCommittedDurableAt) throw new Error('Did not observe committed transaction');
        const afterCommit = capture.log.filter(
          (entry) => entry.startedAt >= lastCommittedDurableAt,
        );
        tails.push(result.doneAt - lastCommittedDurableAt);
        clientTails.push(result.doneAt - (result.committedAt ?? lastCommittedDurableAt));
        postCommitQueries.push(afterCommit.length);
        postCommitQueryTimes.push(afterCommit.reduce((sum, entry) => sum + entry.durationMs, 0));
      }
      printStats('durable committed -> stream done', tails);
      printStats('client saw generation.committed -> stream done', clientTails);
      console.log(
        `post-commit statements: p50 ${stats(postCommitQueries).p50}, p95 ${stats(postCommitQueries).p95}; SQL time p50 ${stats(postCommitQueryTimes).p50}ms`,
      );
    }

    // ---------------------------------------------------------------
    // 6. getChatSourceContext + prompt size (1KB / 200KB note)
    // ---------------------------------------------------------------
    console.log('\n=== 6. getChatSourceContext + prompt size ===');
    {
      const rows: Record<string, unknown>[] = [];
      for (const noteBytes of [1024, 204800]) {
        const noteId = randomUUID();
        const content = 'n'.repeat(noteBytes);
        await db
          .insertInto('app.notes')
          .values({ id: noteId, ownerUserid: userId, title: `Note ${noteBytes}`, content })
          .execute();
        const chat = await newChat(`Note ${noteBytes}`);
        await db
          .insertInto('app.chatSources')
          .values({ chatId: chat.id, noteId, addedByUserid: userId })
          .execute();
        const durations: number[] = [];
        const queryCounts: number[] = [];
        let notes: Awaited<ReturnType<typeof ChatRepository.getChatSourceContext>> = [];
        for (let run = 0; run < 15; run += 1) {
          const capture = beginCapture();
          const startedAt = performance.now();
          try {
            notes = await ChatRepository.getChatSourceContext(db, chat.id);
          } finally {
            durations.push(performance.now() - startedAt);
            capture.stop();
          }
          queryCounts.push(capture.log.length);
        }
        const userContent = formatUserContentWithContext('Summarize the note', notes, []);
        const messages = buildMessages(
          [],
          userContent,
          buildChatSystemPrompt('standard', undefined, 'partner'),
          'standard',
        );
        const formatStart = performance.now();
        formatUserContentWithContext('Summarize the note', notes, []);
        const formatMs = performance.now() - formatStart;
        rows.push({
          noteBytes,
          returnedContentBytes: notes[0]?.content.length ?? 0,
          contextP50Ms: stats(durations).p50,
          contextP95Ms: stats(durations).p95,
          queriesPerCall: stats(queryCounts).p50,
          promptJsonBytes: Buffer.byteLength(JSON.stringify(messages), 'utf8'),
          userMessageChars: userContent.length,
          formatMs: Number(formatMs.toFixed(3)),
        });
      }
      printTable(rows);
      console.log('Prompt includes full note.content without truncation.');
    }

    // ---------------------------------------------------------------
    // 7. GET chat messages cost 100 / 2000 / 20000 + limit clamp
    // ---------------------------------------------------------------
    console.log('\n=== 7. GET chat messages cost (repository + DTO mapping) ===');
    {
      const sizes = [100, 2000, 20000];
      const seeded: Array<{ size: number; chatId: string }> = [];
      // Seed in one transaction with session_replication_role=replica on this
      // dedicated client so the per-row last_message_at trigger doesn't turn
      // 20k inserts into quadratic updates. No schema change.
      const seedClient = new pg.Client({ connectionString: databaseUrl });
      await seedClient.connect();
      try {
        await seedClient.query('BEGIN');
        await seedClient.query('SET LOCAL session_replication_role = replica');
        for (const size of sizes) {
          const chatId = randomUUID();
          await seedClient.query(
            'INSERT INTO app.chats (id, owner_userid, title) VALUES ($1, $2, $3)',
            [chatId, userId, `Messages ${size}`],
          );
          seeded.push({ size, chatId });
          const base = Date.now() - 1_000_000;
          const batchSize = 1000;
          for (let start = 0; start < size; start += batchSize) {
            const end = Math.min(size, start + batchSize);
            const values: unknown[] = [];
            const placeholders: string[] = [];
            for (let index = start; index < end; index += 1) {
              const offset = values.length;
              values.push(
                randomUUID(),
                chatId,
                userId,
                index % 2 === 0 ? 'user' : 'assistant',
                `Message ${index} content for benchmark`,
                new Date(base + index).toISOString(),
              );
              placeholders.push(
                `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6})`,
              );
            }
            await seedClient.query(
              `INSERT INTO app.chat_messages (id, chat_id, author_userid, role, content, createdat) VALUES ${placeholders.join(',')}`,
              values,
            );
          }
        }
        await seedClient.query('COMMIT');
      } catch (error) {
        await seedClient.query('ROLLBACK');
        throw error;
      } finally {
        await seedClient.end();
      }

      const rows: Record<string, unknown>[] = [];
      for (const { size, chatId } of seeded) {
        const defaultRepo: number[] = [];
        const defaultDto: number[] = [];
        const fullRepo: number[] = [];
        const fullDto: number[] = [];
        for (let run = 0; run < 5; run += 1) {
          const repoStart = performance.now();
          const messages = await ChatRepository.getMessagesForOwner(db, chatId, userId, 100, 0);
          if (!messages) throw new Error(`Chat messages not found for ${chatId}`);
          defaultRepo.push(performance.now() - repoStart);
          const dtoStart = performance.now();
          const dtos = await toChatMessageDtos(messages, { chatId, ownerUserId: userId });
          defaultDto.push(performance.now() - dtoStart);
          if (dtos.length !== 100) throw new Error(`Expected 100 messages, got ${dtos.length}`);
        }
        for (let run = 0; run < 3; run += 1) {
          const repoStart = performance.now();
          const messages = await ChatRepository.getMessagesForOwner(db, chatId, userId, size, 0);
          if (!messages) throw new Error(`Chat messages not found for ${chatId}`);
          fullRepo.push(performance.now() - repoStart);
          const dtoStart = performance.now();
          const dtos = await toChatMessageDtos(messages, { chatId, ownerUserId: userId });
          fullDto.push(performance.now() - dtoStart);
          if (dtos.length !== size)
            throw new Error(`Expected ${size} messages, got ${dtos.length}`);
        }
        rows.push({
          totalMessages: size,
          limit100RepoP50Ms: stats(defaultRepo).p50,
          limit100DtoP50Ms: stats(defaultDto).p50,
          limitAllRepoP50Ms: stats(fullRepo).p50,
          limitAllDtoP50Ms: stats(fullDto).p50,
          limitAllTotalP95Ms: stats(fullRepo.map((value, i) => value + fullDto[i]!)).p95,
        });
      }
      printTable(rows);
      const probe = ChatsMessagesQuerySchema.safeParse({ limit: '50000', offset: '-1' });
      const twoThousand = seeded.find((entry) => entry.size === 2000)!;
      const unclamped = await listChatMessages(userId, twoThousand.chatId, {
        limit: '999999',
        offset: '0',
      });
      console.log(
        `limit validation: schema accepts limit=50000, offset=-1 -> ${probe.success}; listChatMessages(limit='999999') returned ${unclamped.length} of 2000 messages.`,
      );
    }

    // ---------------------------------------------------------------
    // 8. NOTIFY listener queries per durable event, no subscribers
    // ---------------------------------------------------------------
    console.log('\n=== 8. NOTIFY listener queries per durable event (no subscribers) ===');
    {
      ChatGenerationStore.start();
      await delay(500);
      const perEventCounts: number[] = [];
      const eventTotals: number[] = [];
      try {
        for (let round = 0; round < 3; round += 1) {
          const chat = await newChat('Notify bench');
          const generationId = randomUUID();
          await ChatRepository.createGenerationRun(db, {
            id: generationId,
            chatId: chat.id,
            ownerUserId: userId,
            kind: 'send',
          });
          const events: Array<{
            event: GenerationHistoryEventPayload;
            idempotencyKey: string;
          }> = [
            {
              event: {
                type: 'generation.started',
                context: {
                  chatId: chat.id,
                  kind: 'send',
                  userMessageId: null,
                  targetAssistantMessageId: null,
                  requestContext: {},
                },
              },
              idempotencyKey: `${generationId}:started`,
            },
            ...Array.from(
              { length: 19 },
              (_, index): { event: GenerationHistoryEventPayload; idempotencyKey: string } => ({
                event: { type: 'generation.phase_changed', phase: 'running' },
                idempotencyKey: `${generationId}:phase:${index}`,
              }),
            ),
          ];
          const capture = beginCapture();
          try {
            await ChatGenerationRepository.appendEvents(db, {
              generationId,
              ownerUserId: userId,
              events,
            });
            const deadline = performance.now() + 5000;
            while (performance.now() < deadline) {
              const listenerQueries = capture.log.filter(
                (entry) => entry.phase === 'ChatGenerationRepository.getEventBySequence',
              ).length;
              if (listenerQueries >= events.length) break;
              await delay(25);
            }
          } finally {
            capture.stop();
          }
          const listenerQueries = capture.log.filter(
            (entry) => entry.phase === 'ChatGenerationRepository.getEventBySequence',
          );
          eventTotals.push(events.length);
          perEventCounts.push(listenerQueries.length);
        }
      } finally {
        await ChatGenerationStore.stop();
      }
      printTable(
        perEventCounts.map((count, index) => ({
          round: index,
          durableEvents: eventTotals[index],
          listenerQueries: count,
          queriesPerEvent: Number((count / eventTotals[index]!).toFixed(2)),
        })),
      );
      console.log('No ChatGenerationStore.subscribe() calls were made.');
    }

    // ---------------------------------------------------------------
    // 9. Per-chunk CPU: provider parse, reducer, SSE response
    // ---------------------------------------------------------------
    console.log('\n=== 9. Per-chunk CPU (1k / 10k chunks) ===');
    {
      const cpuMs = (start: NodeJS.CpuUsage) => {
        const delta = process.cpuUsage(start);
        return (delta.user + delta.system) / 1000;
      };
      function makeProviderChunkChunks(count: number) {
        return async function* (): AsyncGenerator<ChatStreamChunk> {
          for (let index = 0; index < count; index += 1) {
            const last = index === count - 1;
            yield {
              id: `c-${index}`,
              object: 'chat.completion.chunk',
              created: 0,
              model: 'scripted-model',
              choices: [
                {
                  index: 0,
                  delta: { content: 'a' },
                  finishReason: last ? 'stop' : null,
                },
              ],
            };
          }
        };
      }
      const rows: Record<string, unknown>[] = [];
      for (const count of [1000, 10000]) {
        const warmups = 3;
        const measured = 7;
        // Provider parsing through OpenRouterChatModel
        const providerCpu: number[] = [];
        const providerWall: number[] = [];
        for (let run = 0; run < warmups + measured; run += 1) {
          const model = new OpenRouterChatModel({
            model: 'scripted-model',
            messages: [],
            tools: [],
            streamChat: makeProviderChunkChunks(count),
          });
          const cpuStart = process.cpuUsage();
          const wallStart = performance.now();
          let received = 0;
          for await (const input of model.open({
            turnId: 'bench',
            iteration: 0,
            state: chatServer.createGenerationState('bench'),
          })) {
            if (input.type === 'provider-chunk') received += 1;
          }
          const wall = performance.now() - wallStart;
          const cpu = cpuMs(cpuStart);
          if (received !== count)
            throw new Error(`Provider yielded ${received} chunks, expected ${count}`);
          if (run >= warmups) {
            providerCpu.push(cpu);
            providerWall.push(wall);
          }
        }

        // Reducer: reduceGeneration on provider-chunk inputs
        const reducerCpu: number[] = [];
        const reducerWall: number[] = [];
        for (let run = 0; run < warmups + measured; run += 1) {
          let state = chatServer.createGenerationState('bench');
          const cpuStart = process.cpuUsage();
          const wallStart = performance.now();
          for (let index = 0; index < count; index += 1) {
            const step = reduceGeneration(state, {
              type: 'provider-chunk',
              chunk: { content: 'a', reasoning: undefined, toolCalls: undefined },
            });
            state = step.state;
          }
          const wall = performance.now() - wallStart;
          const cpu = cpuMs(cpuStart);
          if (run >= warmups) {
            reducerCpu.push(cpu);
            reducerWall.push(wall);
          }
        }

        // SSE response serialization + stream encoding
        const sseCpu: number[] = [];
        const sseWall: number[] = [];
        for (let run = 0; run < warmups + measured; run += 1) {
          async function* events(): AsyncGenerator<GenerationEvent> {
            for (let index = 0; index < count; index += 1) {
              yield {
                version: 1,
                generationId: 'bench',
                sequence: null,
                type: 'text-delta',
                payload: { type: 'text-delta', text: 'a' },
              };
            }
          }
          const response = chatServer.createGenerationSseResponse(events());
          const cpuStart = process.cpuUsage();
          const wallStart = performance.now();
          const body = await response.text();
          const wall = performance.now() - wallStart;
          const cpu = cpuMs(cpuStart);
          if (!body.endsWith('data: [DONE]\n\n'))
            throw new Error('SSE response did not end with DONE');
          if (run >= warmups) {
            sseCpu.push(cpu);
            sseWall.push(wall);
          }
        }

        rows.push({
          chunks: count,
          providerCpuP50Ms: stats(providerCpu).p50,
          providerUsPerChunk: Number(((stats(providerCpu).p50 * 1000) / count).toFixed(2)),
          providerWallP50Ms: stats(providerWall).p50,
          reducerCpuP50Ms: stats(reducerCpu).p50,
          reducerUsPerChunk: Number(((stats(reducerCpu).p50 * 1000) / count).toFixed(2)),
          reducerWallP50Ms: stats(reducerWall).p50,
          sseCpuP50Ms: stats(sseCpu).p50,
          sseUsPerChunk: Number(((stats(sseCpu).p50 * 1000) / count).toFixed(2)),
          sseWallP50Ms: stats(sseWall).p50,
        });
      }
      printTable(rows);
      console.log(
        'CPU is process.cpuUsage(user+system) delta around one full pass; provider path uses OpenRouterChatModel with a scripted chunk generator (no HTTP/SSE JSON decode).',
      );
    }
  } finally {
    await ChatGenerationStore.stop().catch(() => undefined);
    await authDb.deleteFrom('user').where('id', '=', userId).execute();
    const remainingChats = await db
      .selectFrom('app.chats')
      .select('id')
      .where('ownerUserid', '=', userId)
      .execute();
    const remainingNotes = await db
      .selectFrom('app.notes')
      .select('id')
      .where('ownerUserid', '=', userId)
      .execute();
    console.log(
      `\ncleanup: user ${userId} deleted; remaining chats=${remainingChats.length}, notes=${remainingNotes.length}`,
    );
    await redis.quit().catch(() => undefined);
    await pool.end().catch(() => undefined);
  }
}

try {
  await main();
  if (process.env.BENCH_OUT) writeFileSync(process.env.BENCH_OUT, JSON.stringify(sections));
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
