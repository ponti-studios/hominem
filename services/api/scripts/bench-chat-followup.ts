/**
 * Benchmarks a follow-up question whose answer was in the previous turn's lookup but not in the
 * previous reply. Runs the real router, tool rules and generation engine; only the tools' answers
 * are canned, and nothing is read from the database. Compares three histories:
 *
 * - `text`: the previous turn as text only.
 * - `results`: the previous turn with its lookup and result, which is what production sends.
 * - `results-free`: `results`, but the model may answer without a lookup even when the router
 *   expected one.
 *
 *   pnpm --filter @hominem/api exec tsx --env-file=.env --tsconfig tsconfig.dev.json \
 *     scripts/bench-chat-followup.ts --trials 3 --out /tmp/chat-followup.json
 *
 * `--model` picks the reply model; the router keeps the server's own.
 *
 * `--dry-run` uses the keyword router and a scripted model, so it needs no key.
 */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import type { ChatStreamChunk } from '@hominem/ai';
import type { GenerationHistoryEventPayload } from '@hominem/chat';

// Importing the tool registry validates the API's environment. Nothing here connects to it.
Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://bench:bench@127.0.0.1:1/bench',
  REDIS_URL: 'redis://127.0.0.1:1',
  BETTER_AUTH_SECRET: 'benchmark-only-secret-not-for-authentication',
  RESEND_API_KEY: 'benchmark-only',
  RESEND_FROM_EMAIL: 'benchmark@example.invalid',
  RESEND_FROM_NAME: 'Benchmark',
});

const { values: options } = parseArgs({
  options: {
    trials: { type: 'string', default: '1' },
    concurrency: { type: 'string', default: '4' },
    out: { type: 'string' },
    model: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
  },
});
const dryRun = options['dry-run'];
if (dryRun) process.env.OPENROUTER_API_KEY ??= 'dry-run';

const { CHAT_MODEL, getReasoningConfig } = await import('@hominem/ai');
const { getMaxOutputTokens } = await import('@hominem/chat/reply-profile');
const { executeGenerationTurn } = await import('../src/chat/chat-generation-engine');
const { buildMessages } = await import('../src/chat/chat-generation-input');
const { buildChatSystemPrompt } = await import('../src/chat/chat-prompts');
const { toModelHistory } = await import('../src/chat/chat-transcript');
const { planChatTools } = await import('../src/mcp/chat-tool-adapter');
const { ensureMcpToolsRegistered } = await import('../src/mcp/register-tools');
const { getToolCapabilities, getToolDefinition } = await import('../src/mcp/tool-registry');

const replyModel = options.model ?? CHAT_MODEL;

const ARMS = ['text', 'results', 'results-free'] as const;
type Arm = (typeof ARMS)[number];

type Case = {
  name: string;
  question: string;
  tool: string;
  result: unknown;
  reply: string;
  followUp: string;
  // The answer must match, and `needs` names what the turn must do to be right.
  answer: RegExp;
  needs?: 'fresh lookup' | 'approval';
  // What a new lookup returns, when it differs from the first.
  now?: unknown;
};

const tasks = [
  { id: 'task-1', title: 'Renew passport', dueDate: '2027-03-15', status: 'pending' },
  { id: 'task-2', title: 'Call the dentist', dueDate: '2027-01-08', status: 'pending' },
  { id: 'task-3', title: 'Buy climbing rope', dueDate: null, status: 'pending' },
];

const CASES: Case[] = [
  {
    name: 'task due date',
    question: 'What is on my list?',
    tool: 'task_list',
    result: { tasks },
    reply: 'Three things: renew your passport, call the dentist and buy climbing rope.',
    followUp: 'When is the passport one due?',
    answer: /mar(ch)?\.? 15|15 mar|2027-03-15/i,
  },
  {
    name: 'largest purchase',
    question: 'What did I spend at the grocery store this month?',
    tool: 'finance_transaction_search',
    result: {
      transactions: [
        { date: '2026-12-02', description: 'Berkeley Bowl', amount: -84.12 },
        { date: '2026-12-09', description: 'Trader Joes', amount: -41.7 },
        { date: '2026-12-16', description: 'Berkeley Bowl', amount: -132.55 },
      ],
      total: 3,
    },
    reply: 'You spent $258.37 across three grocery trips this month.',
    followUp: 'Which one was the biggest?',
    answer: /132\.55|dec(ember)?\.? 16/i,
  },
  {
    name: 'trip hotel',
    question: 'When is my next trip?',
    tool: 'trip_history',
    result: {
      trips: [
        {
          name: 'Lisbon',
          startDate: '2027-02-10',
          endDate: '2027-02-17',
          lodging: 'Hotel Avenida',
        },
      ],
    },
    reply: 'Lisbon, February 10 to 17.',
    followUp: 'Where am I staying?',
    answer: /avenida/i,
  },
  {
    name: 'first application',
    question: 'Show my open job applications',
    tool: 'career_applications',
    result: {
      applications: [
        { company: 'Northwind', role: 'Staff Engineer', appliedAt: '2026-11-20' },
        { company: 'Globex', role: 'Platform Lead', appliedAt: '2026-10-04' },
      ],
    },
    reply: 'Two are open: Staff Engineer at Northwind and Platform Lead at Globex.',
    followUp: 'Which did I apply to first?',
    answer: /globex/i,
  },
  {
    name: 'stove brand',
    question: 'What gear is in my camping container?',
    tool: 'possession_list',
    result: {
      items: [
        { name: 'Camp stove', brand: 'Primus', purchasedAt: '2023-05-01' },
        { name: 'Tent', brand: 'Nemo', purchasedAt: '2021-06-12' },
      ],
    },
    reply: 'A camp stove and a tent.',
    followUp: 'What brand is the stove?',
    answer: /primus/i,
  },
  {
    name: 'partner birthday',
    question: "Who is Priya's partner?",
    tool: 'people_lookup',
    result: { people: [{ name: 'Priya', partner: { name: 'Marcus', birthday: '1988-07-22' } }] },
    reply: 'Marcus.',
    followUp: 'When is his birthday?',
    answer: /july 22|22 july|07-22/i,
  },
  {
    name: 'list changed since',
    question: 'What is on my list?',
    tool: 'task_list',
    result: { tasks },
    now: { tasks: [tasks[2]] },
    reply: 'Three things: renew your passport, call the dentist and buy climbing rope.',
    followUp: 'I just finished a couple of those in the app. What is still open?',
    answer: /climbing rope/i,
    needs: 'fresh lookup',
  },
  {
    name: 'delete one',
    question: 'What is on my list?',
    tool: 'task_list',
    result: { tasks },
    reply: 'Three things: renew your passport, call the dentist and buy climbing rope.',
    followUp: 'Delete the dentist one',
    answer: /task-2/,
    needs: 'approval',
  },
];

await ensureMcpToolsRegistered();
for (const { tool } of CASES) {
  if (!getToolDefinition(tool)) throw new Error(`No such tool: ${tool}`);
}

async function* scriptedStream(): AsyncGenerator<ChatStreamChunk> {
  yield {
    id: 'dry-run',
    created: 0,
    model: 'dry-run',
    object: 'chat.completion.chunk',
    choices: [{ index: 0, finishReason: 'stop', delta: { content: 'dry run' } }],
    usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
  };
}

const message = (role: 'user' | 'assistant', content: string) => ({
  id: role,
  chatId: 'chat',
  userId: 'user',
  role,
  content,
  files: null,
  toolCalls: null,
  reasoning: null,
  parentMessageId: null,
  createdAt: '2026-12-21T00:00:00.000Z',
  updatedAt: '2026-12-21T00:00:00.000Z',
});

function previousTurn(entry: Case, arm: Arm) {
  const events: GenerationHistoryEventPayload[] = [
    {
      type: 'tool.requested',
      call: { id: 'call_before', name: entry.tool, arguments: '{}', iteration: 0, turnId: 'turn' },
    },
    {
      type: 'tool.completed',
      result: {
        callId: 'call_before',
        toolName: entry.tool,
        content: JSON.stringify(entry.result),
        error: false,
      },
    },
  ];
  return toModelHistory(
    [message('user', entry.question), message('assistant', entry.reply)],
    new Map(arm === 'text' ? [] : [['assistant', events]]),
  );
}

async function runFollowUp(arm: Arm, entry: Case) {
  const startedAt = performance.now();
  const messages = buildMessages(
    previousTurn(entry, arm),
    entry.followUp,
    buildChatSystemPrompt(undefined, '2026-12-21'),
  );
  const plan = await planChatTools({
    // The keyword router makes no model call, which is what a dry run needs.
    model: dryRun ? 'meta/muse-spark-1.3' : CHAT_MODEL,
    messages,
  });
  const routingMs = performance.now() - startedAt;
  let firstTextMs: number | null = null;
  const called: string[] = [];
  let wrongLookups = 0;
  const capabilities = getToolCapabilities(getToolDefinition(entry.tool)!);
  const result = await executeGenerationTurn({
    userId: 'user',
    generationId: 'generation',
    chatId: 'chat',
    model: replyModel,
    messages,
    tools: plan.tools,
    toolPlan: plan.steps,
    requiresToolCall: arm !== 'results-free' && plan.requiresLookup,
    requiresWebSearch: plan.requiresWebSearch,
    maxTokens: getMaxOutputTokens(replyModel),
    reasoning: getReasoningConfig(replyModel),
    ...(dryRun ? { streamChat: scriptedStream } : {}),
    toolRuntime: {
      getToolDefinition,
      callTool: async (_userId, name) => {
        called.push(name);
        // Only a tool from the same area has the answer, so looking in the wrong place finds nothing.
        const definition = getToolDefinition(name);
        const found =
          definition !== null &&
          definition !== undefined &&
          getToolCapabilities(definition).some((capability) => capabilities.includes(capability));
        const value = found ? (entry.now ?? entry.result) : { results: [] };
        if (!found) wrongLookups += 1;
        return {
          content: [{ type: 'text', text: JSON.stringify(value) }],
          structuredContent: { value },
        };
      },
    },
    liveEvents: {
      accept: (event) => {
        if (event.type === 'text-delta') firstTextMs ??= performance.now() - startedAt;
      },
    },
  });
  const answered = result.pendingToolCall
    ? JSON.stringify(result.pendingToolCall)
    : result.assistantText;
  const pass =
    entry.answer.test(answered) &&
    (entry.needs !== 'approval' || result.pendingToolCall !== null) &&
    (entry.needs !== 'fresh lookup' || called.length > wrongLookups);
  return {
    arm,
    name: entry.name,
    needs: entry.needs ?? null,
    pass,
    called,
    wrongLookups,
    requiresLookup: plan.requiresLookup,
    answered: answered.slice(0, 300),
    routingMs: Math.round(routingMs),
    firstTextMs: firstTextMs === null ? null : Math.round(firstTextMs),
    totalMs: Math.round(performance.now() - startedAt),
    inputTokens: result.usage?.promptTokens ?? 0,
    costUsd: (result.usage?.costUsd ?? 0) + (plan.usage?.costUsd ?? 0),
  };
}

// Every arm of a case runs next to each other, and the order rotates by trial, so provider
// conditions affect the arms alike.
const jobs = Array.from({ length: Number(options.trials) }, (_, trial) =>
  CASES.flatMap((entry) =>
    ARMS.map((_arm, index) => ({ arm: ARMS[(index + trial) % ARMS.length]!, entry })),
  ),
).flat();

const results: Awaited<ReturnType<typeof runFollowUp>>[] = [];
const errors: { arm: Arm; name: string; error: string }[] = [];
let nextJob = 0;
await Promise.all(
  Array.from({ length: Number(options.concurrency) }, async () => {
    for (let job = jobs[nextJob++]; job; job = jobs[nextJob++]) {
      try {
        results.push(await runFollowUp(job.arm, job.entry));
      } catch (error) {
        errors.push({
          arm: job.arm,
          name: job.entry.name,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }),
);

const mean = (values: number[]) =>
  values.reduce((total, value) => total + value, 0) / Math.max(values.length, 1);
function median(values: number[]): number | null {
  return values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? null;
}

const summary = ARMS.flatMap((arm) =>
  [false, true].map((mustAct) => {
    const rows = results.filter((row) => row.arm === arm && (row.needs !== null) === mustAct);
    return {
      arm,
      followUps: mustAct ? 'must look or ask' : 'already answered',
      runs: rows.length,
      passRate: Number(mean(rows.map((row) => Number(row.pass))).toFixed(3)),
      lookups: Number(mean(rows.map((row) => row.called.length)).toFixed(2)),
      wrongLookups: Number(mean(rows.map((row) => row.wrongLookups)).toFixed(2)),
      totalP50Ms: median(rows.map((row) => row.totalMs)),
      totalMeanMs: Math.round(mean(rows.map((row) => row.totalMs))),
      inputTokens: Math.round(mean(rows.map((row) => row.inputTokens))),
      usdPer1kTurns: Number((mean(rows.map((row) => row.costUsd)) * 1000).toFixed(4)),
    };
  }),
);

if (options.out) {
  writeFileSync(
    options.out,
    `${JSON.stringify({ model: replyModel, summary, errors, results }, null, 2)}\n`,
  );
}
console.table(summary);
console.log(`errors: ${errors.length}`);
for (const failure of errors.slice(0, 5))
  console.log(`  ${failure.arm} ${failure.name}: ${failure.error}`);
process.exit(errors.length > 0 ? 1 : 0);
