/**
 * Benchmarks a chat turn up to its first useful output: the first text, or the first tool call
 * that does real work. Compares four ways of giving the reply model its tools:
 *
 * - `routed`: production today. The router picks capabilities and every tool in them is sent.
 * - `search`: no router. The everyday tools plus `search_tools`; found tools join the next round.
 * - `keyword`: `search`, but areas whose words appear in the message are sent from the start.
 * - `parallel`: `routed`, but a reply with only the everyday tools starts alongside the router.
 *   Its output is held until the router answers, then kept if nothing else was needed.
 *
 * Tools are never executed and nothing is read from the database.
 *
 *   pnpm --filter @hominem/api exec tsx --env-file=.env --tsconfig tsconfig.dev.json \
 *     scripts/bench-chat-turn.ts --trials 3 --out /tmp/chat-turn.json
 *
 * `--arms routed,parallel` runs only those setups. `--model` picks the reply model; the router
 * keeps the server's own.
 *
 * `--dry-run` uses the keyword router and a scripted model, so it needs no key.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import type { ChatFunctionTool, ChatMessages, ChatStreamChunk } from '@hominem/ai';
import { z } from 'zod';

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
    arms: { type: 'string', default: 'routed,search,keyword,parallel' },
    out: { type: 'string' },
    model: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
  },
});
if (options['dry-run']) process.env.OPENROUTER_API_KEY ??= 'dry-run';

const ai = await import('@hominem/ai');
const { getMaxOutputTokens } = await import('@hominem/chat/reply-profile');
const { reconstructProviderToolCalls } = await import('@hominem/chat/server');
const { buildMessages } = await import('../src/chat/chat-generation-input');
const { chatToolName } = await import('../src/chat/chat-tool-name');
const { buildChatSystemPrompt } = await import('../src/chat/chat-prompts');
const { planChatTools } = await import('../src/mcp/chat-tool-adapter');
const { CORE_CAPABILITIES, keywordRoute } = await import('../src/mcp/chat-routing');
const { CAPABILITIES } = await import('../src/application/capability-domains');
const { searchTools, searchToolsInputSchema } = await import('../src/mcp/discovery');
const { ensureMcpToolsRegistered } = await import('../src/mcp/register-tools');
const { describeCapability } = await import('../src/mcp/tool-planner');
const { getToolCapabilities, getToolDefinition, listTools } =
  await import('../src/mcp/tool-registry');

const armSchema = z.enum(['routed', 'search', 'keyword', 'parallel']);
type Arm = z.infer<typeof armSchema>;

const caseSchema = z.object({
  name: z.string(),
  category: z.string(),
  input: z.string(),
  previous: z.object({ user: z.string(), reply: z.string() }).optional(),
  needs: z.array(z.string()),
  allow: z.array(z.string()).optional(),
  webSearch: z.boolean(),
});
type Case = z.infer<typeof caseSchema>;

const ARMS = z.array(armSchema).parse(options.arms.split(','));
const MAX_ROUNDS = 3;
const ROUND_TIMEOUT_MS = 60_000;
const model = options.model ?? ai.CHAT_MODEL;
// The keyword router makes no model call, which is what a dry run needs.
const routerModel = options['dry-run'] ? 'meta/muse-spark-1.3' : ai.CHAT_MODEL;

const SEARCH_TOOL: ChatFunctionTool = {
  type: 'function',
  function: {
    name: 'search_tools',
    description:
      "Find tools for the user's saved data: finance, travel, places, career, health, people, possessions, collections, media, social and tags. The tools it returns can be called on your next turn.",
    parameters: ai.convertSchemaToJsonSchema(searchToolsInputSchema),
  },
};
const WEB_SEARCH_TOOL: ChatFunctionTool = {
  type: 'openrouter:web_search',
  parameters: { engine: 'exa', maxResults: 5, maxTotalResults: 5 },
};

await ensureMcpToolsRegistered();
const definitions = listTools();

// The engine's rule at the start of a turn: a tool that needs an earlier result is not offered.
function availableAtStart(name: string): boolean {
  const definition = getToolDefinition(name);
  if (!definition) return true;
  if (definition.guidance?.dependencies?.length) return false;
  return definition.readOnly || definition.standaloneWrite === true;
}

function toChatTool(name: string): ChatFunctionTool {
  const definition = getToolDefinition(name)!;
  return {
    type: 'function',
    function: {
      name,
      description: describeCapability(definition),
      parameters: ai.convertSchemaToJsonSchema(
        definition.chatInputSchema ?? definition.inputSchema,
      ),
    },
  };
}

const coreTools = definitions
  .filter((definition) =>
    getToolCapabilities(definition).some((capability) => CORE_CAPABILITIES.includes(capability)),
  )
  .map((definition) => definition.name)
  .filter(availableAtStart)
  .map(toChatTool);

// Areas named by the message's own words. The keyword router answers a personal message that
// names none with every area, which is the catalog this setup is meant to avoid sending.
function keywordTools(input: string): ChatFunctionTool[] {
  const { capabilities } = keywordRoute(input);
  if (capabilities.length === CAPABILITIES.length) return [];
  const offered = new Set(coreTools.map(chatToolName));
  return definitions
    .filter(
      (definition) =>
        !offered.has(definition.name) &&
        availableAtStart(definition.name) &&
        getToolCapabilities(definition).some((capability) => capabilities.includes(capability)),
    )
    .map((definition) => toChatTool(definition.name));
}

// Stands in for the model in a dry run: searches once if it can, then calls the first tool.
async function* scriptedStream(tools: ChatFunctionTool[]): AsyncGenerator<ChatStreamChunk> {
  const names = tools.map(chatToolName);
  const searched = names.length > coreTools.length + 2;
  const name = names.includes('search_tools') && !searched ? 'search_tools' : names[0]!;
  yield {
    id: 'dry-run',
    created: 0,
    model: 'dry-run',
    object: 'chat.completion.chunk',
    choices: [
      {
        index: 0,
        finishReason: 'tool_calls',
        delta: {
          toolCalls: [
            {
              index: 0,
              id: 'call_dry_run',
              type: 'function',
              function: { name, arguments: JSON.stringify({ query: 'transactions spending' }) },
            },
          ],
        },
      },
    ],
    usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
  };
}

async function runRound(messages: ChatMessages[], tools: ChatFunctionTool[], forceTool: boolean) {
  const startedAt = performance.now();
  const calls = new Map<number, { index: number; id?: string; function: ToolFunction }>();
  let text = '';
  let firstTextMs: number | null = null;
  let usage: ReturnType<typeof ai.getChatCompletionUsage> = null;
  let finished = false;
  const reasoning = ai.getReasoningConfig(model);
  const stream = options['dry-run']
    ? scriptedStream(tools)
    : ai.streamChatCompletion(
        {
          model,
          messages,
          tools,
          toolChoice: forceTool ? 'required' : 'auto',
          parallelToolCalls: false,
          maxTokens: getMaxOutputTokens(model),
          ...(reasoning ? { reasoning } : {}),
        },
        { signal: AbortSignal.timeout(ROUND_TIMEOUT_MS) },
      );
  for await (const chunk of stream) {
    if (chunk.error) throw new Error(chunk.error.message);
    const delta = chunk.choices?.[0]?.delta;
    if (delta?.content) {
      firstTextMs ??= performance.now() - startedAt;
      text += delta.content;
    }
    for (const call of delta?.toolCalls ?? []) {
      const previous = calls.get(call.index);
      calls.set(call.index, {
        index: call.index,
        id: call.id ?? previous?.id,
        function: {
          name: call.function?.name ?? previous?.function.name,
          arguments: `${previous?.function.arguments ?? ''}${call.function?.arguments ?? ''}`,
        },
      });
    }
    finished ||= chunk.choices?.some((choice) => choice.finishReason != null) ?? false;
    const chunkUsage = ai.getChatCompletionUsage(chunk);
    usage = chunkUsage ?? usage;
    // The provider can hold the connection open long after the usage trailer.
    if (finished && usage) break;
  }
  return {
    toolCalls: reconstructProviderToolCalls(calls),
    text,
    firstTextMs,
    ms: performance.now() - startedAt,
    usage,
  };
}

type ToolFunction = { name?: string; arguments: string };

async function runTurn(arm: Arm, entry: Case) {
  const startedAt = performance.now();
  const history: ChatMessages[] = entry.previous
    ? [
        { role: 'user', content: entry.previous.user },
        { role: 'assistant', content: entry.previous.reply },
      ]
    : [];
  const messages = buildMessages(history, entry.input, buildChatSystemPrompt());
  let tools: ChatFunctionTool[];
  let forceTool = false;
  let inputTokens = 0;
  let cachedTokens = 0;
  let costUsd = 0;
  let routingMs = 0;
  let speculation: 'kept' | 'discarded' | null = null;
  let kept: Awaited<ReturnType<typeof runRound>> | null = null;
  let unused: Promise<number> = Promise.resolve(0);
  if (arm === 'routed' || arm === 'parallel') {
    const early =
      arm === 'parallel' ? runRound([...messages], coreTools, false).catch(() => null) : null;
    const plan = await planChatTools({ model: routerModel, messages });
    routingMs = performance.now() - startedAt;
    costUsd += plan.usage?.costUsd ?? 0;
    if (early) {
      const onlyEveryday =
        !plan.requiresWebSearch &&
        (!plan.requiresLookup ||
          plan.capabilities.every((capability) => CORE_CAPABILITIES.includes(capability)));
      if (onlyEveryday) {
        const round = await early;
        // The router expected a lookup, so a reply that made none is asked again, as today.
        if (round && (!plan.requiresLookup || round.toolCalls.length > 0)) kept = round;
      }
      speculation = kept ? 'kept' : 'discarded';
      // A thrown-away reply is still paid for.
      if (!kept) unused = early.then((round) => round?.usage?.costUsd ?? 0);
    }
    tools = plan.tools.filter(
      (tool) => tool.type !== 'function' || availableAtStart(chatToolName(tool)),
    );
    forceTool = plan.requiresLookup || plan.requiresWebSearch === true;
  } else {
    tools = [...coreTools, SEARCH_TOOL, WEB_SEARCH_TOOL];
    if (arm === 'keyword') tools.push(...keywordTools(entry.input));
  }

  const toolsSent: number[] = [];
  const searches: string[] = [];
  let called: string | null = null;
  let firstTextMs: number | null = null;
  let actionMs: number | null = null;
  let rounds = 0;
  if (kept) {
    rounds = 1;
    tools = coreTools;
    toolsSent.push(tools.length);
    inputTokens += kept.usage?.promptTokens ?? 0;
    cachedTokens += kept.usage?.cachedPromptTokens ?? 0;
    costUsd += kept.usage?.costUsd ?? 0;
    // Held until the router answered.
    if (kept.firstTextMs !== null) firstTextMs = Math.max(routingMs, kept.firstTextMs);
    called = kept.toolCalls[0]?.function.name ?? null;
    actionMs = firstTextMs ?? Math.max(routingMs, kept.ms);
  }
  while (rounds < MAX_ROUNDS && actionMs === null) {
    rounds += 1;
    toolsSent.push(tools.length);
    const roundStartMs = performance.now() - startedAt;
    const round = await runRound(messages, tools, forceTool && rounds === 1);
    inputTokens += round.usage?.promptTokens ?? 0;
    cachedTokens += round.usage?.cachedPromptTokens ?? 0;
    costUsd += round.usage?.costUsd ?? 0;
    if (round.firstTextMs !== null) firstTextMs ??= roundStartMs + round.firstTextMs;
    const call = round.toolCalls[0];
    if (call?.function.name === 'search_tools') {
      const { query, limit } = searchToolsInputSchema.parse(JSON.parse(call.function.arguments));
      searches.push(query);
      const found = searchTools(query, definitions, limit);
      const offered = new Set(tools.map(chatToolName));
      tools = [
        ...tools,
        ...found.tools
          .map((tool) => tool.name)
          .filter((name) => !offered.has(name) && availableAtStart(name))
          .map(toChatTool),
      ];
      messages.push({ role: 'assistant', content: null, toolCalls: [call] });
      messages.push({ role: 'tool', toolCallId: call.id, content: JSON.stringify(found) });
      continue;
    }
    called = call?.function.name ?? null;
    actionMs = firstTextMs ?? performance.now() - startedAt;
  }

  costUsd += await unused;

  const definition = called ? getToolDefinition(called) : null;
  const capabilities: string[] = definition ? getToolCapabilities(definition) : [];
  const acceptable = [...entry.needs, ...(entry.allow ?? [])];
  const pass =
    entry.needs.length > 0
      ? capabilities.some((capability) => acceptable.includes(capability))
      : actionMs !== null &&
        (called === null || capabilities.some((capability) => acceptable.includes(capability)));
  return {
    arm,
    name: entry.name,
    category: entry.category,
    needsTool: entry.needs.length > 0,
    pass,
    called,
    searches,
    rounds,
    speculation,
    toolsSent,
    routingMs: Math.round(routingMs),
    firstTextMs: firstTextMs === null ? null : Math.round(firstTextMs),
    actionMs: actionMs === null ? null : Math.round(actionMs),
    inputTokens,
    cachedTokens,
    costUsd,
  };
}

const casesUrl = new URL('../../evals/chat/routing/expected-cases.json', import.meta.url);
// Web search runs inside the provider, so there is no tool call to grade.
const cases = z
  .array(caseSchema)
  .parse(JSON.parse(readFileSync(casesUrl, 'utf8')))
  .filter((entry) => !entry.webSearch);

// Every arm of a case runs next to each other, so provider conditions affect them alike.
const jobs = Array.from({ length: Number(options.trials) }, (_, trial) =>
  cases.flatMap((entry) =>
    // Rotated by trial, so no arm always goes first.
    ARMS.map((_, index) => ({ arm: ARMS[(index + trial) % ARMS.length]!, entry })),
  ),
).flat();

const results: Awaited<ReturnType<typeof runTurn>>[] = [];
const errors: { arm: Arm; name: string; error: string }[] = [];
let nextJob = 0;
await Promise.all(
  Array.from({ length: Number(options.concurrency) }, async () => {
    for (let job = jobs[nextJob++]; job; job = jobs[nextJob++]) {
      try {
        results.push(await runTurn(job.arm, job.entry));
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

function percentile(values: number[], p: number): number | null {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? null;
}
const mean = (values: number[]) =>
  values.reduce((total, value) => total + value, 0) / Math.max(values.length, 1);

const summary = ARMS.flatMap((arm) =>
  [true, false].map((needsTool) => {
    const rows = results.filter((row) => row.arm === arm && row.needsTool === needsTool);
    const times = rows.flatMap((row) => (row.actionMs === null ? [] : [row.actionMs]));
    return {
      arm,
      turns: needsTool ? 'needs a tool' : 'no tool',
      runs: rows.length,
      passRate: Number(mean(rows.map((row) => Number(row.pass))).toFixed(3)),
      actionP50Ms: percentile(times, 0.5),
      actionP90Ms: percentile(times, 0.9),
      rounds: Number(mean(rows.map((row) => row.rounds)).toFixed(2)),
      kept: rows.filter((row) => row.speculation === 'kept').length,
      inputTokens: Math.round(mean(rows.map((row) => row.inputTokens))),
      cachedTokens: Math.round(mean(rows.map((row) => row.cachedTokens))),
      usdPer1kTurns: Number((mean(rows.map((row) => row.costUsd)) * 1000).toFixed(4)),
    };
  }),
);

if (options.out) {
  writeFileSync(options.out, `${JSON.stringify({ model, summary, errors, results }, null, 2)}\n`);
}
console.table(summary);
console.log(`errors: ${errors.length}`);
for (const failure of errors.slice(0, 5))
  console.log(`  ${failure.arm} ${failure.name}: ${failure.error}`);
process.exit(errors.length > 0 ? 1 : 0);
