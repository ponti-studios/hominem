import { randomUUID } from 'node:crypto';

import { Dispatcher, getGlobalDispatcher, MockAgent, setGlobalDispatcher } from 'undici';
import { z } from 'zod';

import * as resendMock from './resend-mock';
import { scriptedFlowStep } from './scripted-flows';
import { scriptedTaskCommand } from './scripted-task-command';

// Single owner of every scripted external-provider response (OpenRouter,
// Resend) when scripted mode is on (USE_SCRIPTED_AI=true / ENV=scripted), at the undici dispatcher level.
//
// Why one dispatcher and not one MSW `setupServer()` per provider: MSW's
// interceptors never see requests made by @openrouter/sdk's default fetcher
// on this stack — verified empirically, even `onUnhandledRequest: 'error'`
// never fired, meaning MSW's patch was never reached at all. Separately,
// running two independent `setupServer()` instances (one per provider) is a
// documented MSW footgun: each patches the same shared global fetch/http
// hooks, and the second `.listen()` can silently orphan the first's
// interceptor rather than compose with it — which is exactly what happened
// here (Resend, installed second, worked; OpenRouter, installed first,
// didn't). A single dispatcher with a small route table sidesteps both
// problems: it's the mechanism undici's own fetch() actually calls through
// to (confirmed by reading its `dispatch` helper), and there is structurally
// only one thing that can ever own the global dispatcher slot, so a second
// install can't orphan a first one — every caller shares the same instance
// and the same install/teardown lifecycle.

// ============================================================================
// OpenRouter: deterministic chat-completion responses
// ============================================================================

const openRouterToolCallSchema = z.object({
  id: z.string().optional(),
  function: z.object({ name: z.string().optional() }).optional(),
});

const openRouterMessageSchema = z.object({
  role: z.string().optional(),
  content: z.unknown().optional(),
  // The wire format is snake_case; camelCase is accepted in case a client sends it.
  tool_calls: z.array(openRouterToolCallSchema).optional(),
  toolCalls: z.array(openRouterToolCallSchema).optional(),
  tool_call_id: z.string().optional(),
  toolCallId: z.string().optional(),
});

const openRouterRequestSchema = z.object({
  messages: z.array(openRouterMessageSchema).optional(),
  response_format: z.unknown().optional(),
  stream: z.boolean().optional(),
  tools: z
    .array(z.object({ function: z.object({ name: z.string().optional() }).optional() }))
    .optional(),
});

type OpenRouterMessage = z.infer<typeof openRouterMessageSchema>;
type OpenRouterRequest = z.infer<typeof openRouterRequestSchema>;

type ScriptedContext = {
  request: OpenRouterRequest;
  toolNames: Set<string>;
  userText: string;
  hasToolResult: boolean;
  turnResults: { name: string; content: string }[];
  hasRejectedToolResult: boolean;
  hasFailedToolResult: boolean;
};

type ScriptedRule<T> = {
  matches: (context: ScriptedContext) => boolean;
  resolve: (context: ScriptedContext) => T;
};

let requestNumber = 0;
const failedProviderRequests = new Set<string>();
const CONTROLLED_DELAY_MS = 750;

function hasControl(userText: string, control: string) {
  return new RegExp(`\\b${control}\\b`, 'i').test(userText);
}

function sse(value: unknown) {
  return `data: ${JSON.stringify(value)}\n\n`;
}

function firstMatchingRule<T>(rules: readonly ScriptedRule<T>[], context: ScriptedContext): T {
  const rule = rules.find((candidate) => candidate.matches(context));
  if (!rule) throw new Error('No scripted provider rule matched');
  return rule.resolve(context);
}

// Tool results since the latest user message, each with the name of the tool that made it.
function turnToolResults(messages: OpenRouterMessage[]) {
  const names = new Map<string, string>();
  for (const message of messages) {
    for (const call of message.tool_calls ?? message.toolCalls ?? []) {
      if (call.id && call.function?.name) names.set(call.id, call.function.name);
    }
  }
  const lastUser = messages.map((message) => message.role).lastIndexOf('user');
  return messages
    .slice(lastUser + 1)
    .filter((message) => message.role === 'tool')
    .map((message) => ({
      name: names.get(message.tool_call_id ?? message.toolCallId ?? '') ?? '',
      content: String(message.content ?? ''),
    }));
}

function createContext(request: OpenRouterRequest): ScriptedContext {
  const messages = request.messages ?? [];
  const latestUserMessage = [...messages].reverse().find((message) => message.role === 'user');
  return {
    request,
    toolNames: new Set(
      (request.tools ?? [])
        .map((tool) => tool.function?.name)
        .filter((name): name is string => Boolean(name)),
    ),
    hasToolResult: messages.some((message) => message.role === 'tool'),
    turnResults: turnToolResults(messages),
    hasRejectedToolResult: messages.some(
      (message) => message.role === 'tool' && /rejected/i.test(String(message.content ?? '')),
    ),
    hasFailedToolResult: messages.some(
      (message) => message.role === 'tool' && /error/i.test(String(message.content ?? '')),
    ),
    userText: typeof latestUserMessage?.content === 'string' ? latestUserMessage.content : '',
  };
}

// Deterministic time-block extraction for the Omiro Time composer (see
// apps/omiro/tests/e2e/time-composer.yaml). The request text picks the intent; dates are
// relative to the reference time in the prompt, so the e2e flows stay stable on any day.
function scriptedTimeBlock(userText: string) {
  const reference = new Date(userText.match(/Current date and time: (\S+)/)?.[1] ?? Date.now());
  const input = userText.match(/User input: ([^\n]*)/)?.[1]?.trim() ?? '';
  const at = (days: number, hour: number) => {
    const date = new Date(reference);
    date.setUTCDate(date.getUTCDate() + days);
    date.setUTCHours(hour, 0, 0, 0);
    return date.toISOString();
  };
  const block = {
    primary_intent: 'add_task',
    title: input || null,
    target_title: null,
    participants: null,
    location: null,
    duration: null,
    start_time: null,
    end_time: null,
    scheduling_window_start: null,
    scheduling_window_end: null,
    deadline_fixed: null,
    recurrence_rule: null,
  };
  if (/\bwhat do i have\b/i.test(input)) {
    return {
      ...block,
      primary_intent: 'search',
      title: null,
      scheduling_window_start: at(0, 0),
      scheduling_window_end: at(7, 0),
    };
  }
  if (/\bwhen can i\b|\bfree time\b/i.test(input)) {
    return {
      ...block,
      primary_intent: 'schedule_gap_fill',
      duration: 30,
      scheduling_window_start: reference.toISOString(),
      scheduling_window_end: at(1, 0),
    };
  }
  if (/\bcoffee with\b/i.test(input)) {
    return { ...block, primary_intent: 'add_event', start_time: at(1, 16), end_time: at(1, 17) };
  }
  return block;
}

// Deterministic brain dump sorting (see apps/omiro/tests/argent/brain-dump.yaml): a sentence that
// starts with "remember" becomes a note, any other a task.
function scriptedBrainDump(userText: string) {
  const dump = userText.slice(userText.indexOf('\n\n') + 2);
  const sentences = dump
    .split(/[.\n]/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  const remembered = /^remember /i;
  return {
    tasks: sentences.filter((sentence) => !remembered.test(sentence)).map((title) => ({ title })),
    notes: sentences
      .filter((sentence) => remembered.test(sentence))
      .map((sentence) => {
        const title = sentence.replace(remembered, '');
        return { title, content: title };
      }),
    question: null,
  };
}

const responseFormatSchema = z.object({
  json_schema: z.object({ name: z.string().optional() }).optional(),
  jsonSchema: z.object({ name: z.string().optional() }).optional(),
});

function structuredResponseName(format: unknown) {
  const value = responseFormatSchema.safeParse(format);
  return value.success ? (value.data.json_schema?.name ?? value.data.jsonSchema?.name) : undefined;
}

const ADD_TASK_PATTERN = /\badd a task\b/i;
const COLLECTION_WRITE_PATTERN = /collection/i;
const LIST_PATTERN = /\b(list|show)\b/i;

const toolNameRules: readonly ScriptedRule<string | null>[] = [
  // Mirrors a real model on "add a task ...": check existing tasks, then create.
  {
    matches: ({ toolNames, userText, turnResults }) =>
      toolNames.has('task_list') && ADD_TASK_PATTERN.test(userText) && turnResults.length === 0,
    resolve: () => 'task_list',
  },
  {
    matches: ({ toolNames, userText, turnResults }) =>
      toolNames.has('task_create') && ADD_TASK_PATTERN.test(userText) && turnResults.length === 1,
    resolve: () => 'task_create',
  },
  // Steps are exposed one at a time, so a collection write is a lookup of what
  // exists followed by the write itself.
  {
    matches: ({ toolNames, userText, turnResults }) =>
      toolNames.has('list_collections') &&
      !toolNames.has('create_collection') &&
      COLLECTION_WRITE_PATTERN.test(userText) &&
      !LIST_PATTERN.test(userText) &&
      turnResults.length === 0,
    resolve: () => 'list_collections',
  },
  {
    matches: ({ toolNames, userText, turnResults, hasRejectedToolResult }) =>
      toolNames.has('create_collection') &&
      COLLECTION_WRITE_PATTERN.test(userText) &&
      turnResults.some((result) => result.name === 'list_collections') &&
      !turnResults.some((result) => result.name === 'create_collection') &&
      !hasRejectedToolResult,
    resolve: () => 'create_collection',
  },
  {
    matches: ({ hasToolResult }) => hasToolResult,
    resolve: () => null,
  },
  {
    matches: ({ toolNames, userText }) =>
      toolNames.has('create_collection') && /\bSCRIPT:TOOL_CALL\b/i.test(userText),
    resolve: () => 'create_collection',
  },
  {
    matches: ({ toolNames, userText }) =>
      toolNames.has('create_collection') &&
      /collection/i.test(userText) &&
      !/\b(list|show)\b/i.test(userText),
    resolve: () => 'create_collection',
  },
  {
    matches: ({ toolNames, userText }) =>
      toolNames.has('list_collections') && /list|show/i.test(userText),
    resolve: () => 'list_collections',
  },
  { matches: () => true, resolve: () => null },
];

// `SCRIPT:SAY=<text>` on the latest user turn makes the scripted model reply with exactly that
// text (to the end of the line), so a scenario can pick its own reply without a new rule.
const SAY_PATTERN = /SCRIPT:SAY=([^\n]*)/;

const contentRules: readonly ScriptedRule<string>[] = [
  {
    matches: ({ hasToolResult, userText }) => !hasToolResult && SAY_PATTERN.test(userText),
    resolve: ({ userText }) => userText.match(SAY_PATTERN)?.[1]?.trim() ?? '',
  },
  {
    matches: ({ hasToolResult, toolNames, userText }) =>
      hasToolResult && toolNames.has('task_create') && ADD_TASK_PATTERN.test(userText),
    resolve: () => 'Added your task.',
  },
  {
    matches: ({ hasRejectedToolResult }) => hasRejectedToolResult,
    resolve: () => 'The tool request was rejected.',
  },
  {
    matches: ({ hasFailedToolResult }) => hasFailedToolResult,
    resolve: () => 'The tool request failed.',
  },
  {
    matches: ({ hasToolResult, userText }) => hasToolResult && /SCRIPT:TOOL_READY/i.test(userText),
    resolve: () => 'SCRIPT:TOOL_READY',
  },
  {
    matches: ({ hasToolResult }) => hasToolResult,
    resolve: () => 'The collection was created successfully.',
  },
  {
    matches: ({ userText }) => /\b(reject|rejected|deny|denied)\b/i.test(userText),
    resolve: () => 'The tool request was rejected.',
  },
  {
    matches: () => true,
    resolve: ({ userText }) => `Scripted response: ${userText || 'Ready.'}`,
  },
];

function openRouterResponseBody(request: OpenRouterRequest) {
  const context = createContext(request);
  // Natural-language flow scripts (see scripted-flows.ts) take precedence for chat turns.
  const flowStep =
    request.response_format === undefined
      ? scriptedFlowStep({
          userText: context.userText,
          toolNames: context.toolNames,
          turnResults: context.turnResults,
        })
      : null;
  const flowTool = flowStep && 'tool' in flowStep ? flowStep : null;
  const toolName = flowStep ? (flowTool?.tool ?? null) : firstMatchingRule(toolNameRules, context);
  const shouldFailTool = /SCRIPT:TOOL_FAIL/i.test(context.userText);
  const id = `scripted-${++requestNumber}`;
  const toolCall = {
    index: 0,
    id: `scripted-call-${requestNumber}`,
    type: 'function',
    function: {
      name: toolName ?? 'create_collection',
      arguments: flowTool
        ? JSON.stringify(flowTool.args)
        : shouldFailTool
          ? '{invalid'
          : toolName === 'list_collections' || toolName === 'task_list'
            ? '{}'
            : toolName === 'task_create'
              ? JSON.stringify({
                  title: 'Set up Google Home for living room lights',
                  artifactType: 'task',
                })
              : JSON.stringify({
                  description: 'Created by the local scripted provider',
                  name: 'Browser scripted provider collection',
                  visibility: 'private',
                }),
    },
  };
  const content =
    flowStep && 'text' in flowStep ? flowStep.text : firstMatchingRule(contentRules, context);
  const isStructured = request.response_format !== undefined;
  const structuredName = structuredResponseName(request.response_format);
  const responseContent = isStructured
    ? structuredName === 'time_block_extraction'
      ? JSON.stringify(scriptedTimeBlock(context.userText))
      : structuredName === 'task_command'
        ? JSON.stringify(scriptedTaskCommand(context.userText))
        : structuredName === 'brain_dump_extraction'
          ? JSON.stringify(scriptedBrainDump(context.userText))
          : JSON.stringify({
              capabilities: ['collections'],
              requiresLookup: /collection/i.test(context.userText),
            })
    : content;
  const isInitialConfirmationRejection =
    /SCRIPT:CONFIRM_REJECT/i.test(context.userText) && !context.hasToolResult;
  const isRejectedRequest = /\b(reject|rejected|deny|denied)\b/i.test(context.userText);
  const delta =
    toolName && (!isRejectedRequest || isInitialConfirmationRejection)
      ? { tool_calls: [toolCall] }
      : { content };
  const payload = {
    id,
    object: 'chat.completion.chunk',
    created: Math.floor(Date.now() / 1000),
    model: 'hominem/scripted-chat',
    usage: {
      prompt_tokens: 1,
      completion_tokens: 1,
      total_tokens: 2,
      cost: 0,
    },
    choices: [{ index: 0, delta, finish_reason: null }],
  };

  if (!request.stream) {
    return JSON.stringify({
      ...payload,
      object: 'chat.completion',
      system_fingerprint: null,
      choices: [
        {
          index: 0,
          message: {
            role: 'assistant',
            ...(isStructured ? { content: responseContent } : delta),
          },
          finish_reason: 'stop',
        },
      ],
    });
  }

  return `${sse(payload)}${sse({
    ...payload,
    choices: [{ ...payload.choices[0], delta: {}, finish_reason: 'stop' }],
  })}data: [DONE]\n\n`;
}

// What the API actually sent to the model, for scenarios that assert on the prompt. Only chat turns
// (not the structured planner calls) are recorded, in the order they arrived.
const recordedChatRequests: Record<string, unknown>[] = [];

export function recordedProviderRequests(): readonly Record<string, unknown>[] {
  return recordedChatRequests.map((request) => ({ ...request }));
}

export function clearRecordedProviderRequests(): void {
  recordedChatRequests.length = 0;
}

async function openRouterResponder(rawBody: string): Promise<ScriptedResponse> {
  const rawRequest: unknown = rawBody ? JSON.parse(rawBody) : {};
  const body = openRouterRequestSchema.parse(rawRequest);
  if (!body.response_format) {
    recordedChatRequests.push(z.record(z.string(), z.unknown()).parse(rawRequest));
  }
  const userMessages = (body.messages ?? [])
    .filter((message) => message.role === 'user')
    .map((message) => (typeof message.content === 'string' ? message.content : ''));
  const userText = userMessages.join('\n');
  const latestUserText = userMessages.at(-1) ?? '';
  const failureMarker = latestUserText
    .match(/SCRIPT:PROVIDER_FAIL(?:-[A-Z0-9]+)?/i)?.[0]
    .toUpperCase();
  if (!body.response_format && failureMarker && !failedProviderRequests.has(failureMarker)) {
    failedProviderRequests.add(failureMarker);
    return {
      status: 400,
      headers: { 'content-type': 'application/json' },
      frames: [
        { data: JSON.stringify({ error: { code: 400, message: 'Scripted provider failure' } }) },
      ],
    };
  }

  const response = openRouterResponseBody(body);
  const controlledStream =
    body.stream &&
    ['SCRIPT:STREAM', 'SCRIPT:DISCONNECT', 'SCRIPT:REPLAY', 'SCRIPT:ACTIVE_RELOAD'].some(
      (control) => hasControl(userText, control),
    );
  // Holds belong to the turn that asks for them, not to every later turn in the chat. The mock
  // sends a response all at once, so a hold has to stay under the server's 10s idle timeout.
  const holdForSimulator = body.stream && hasControl(latestUserText, '__MAESTRO_SLOW_STREAM__');
  const delayBeforeMs =
    holdForSimulator || (body.stream && hasControl(latestUserText, 'SCRIPT:CANCEL_BEFORE'))
      ? CONTROLLED_DELAY_MS * 12
      : 0;
  const headers = { 'content-type': body.stream ? 'text/event-stream' : 'application/json' };

  if (!controlledStream || holdForSimulator) {
    return {
      status: 200,
      headers,
      frames: [{ data: response, delayMsBefore: delayBeforeMs }],
    };
  }

  const frameDelayMs = ['SCRIPT:DISCONNECT', 'SCRIPT:REPLAY', 'SCRIPT:ACTIVE_RELOAD'].some(
    (control) => hasControl(userText, control),
  )
    ? CONTROLLED_DELAY_MS * 2
    : CONTROLLED_DELAY_MS;
  const frames = response
    .split('\n\n')
    .filter(Boolean)
    .map((frame, index) => ({
      data: `${frame}\n\n`,
      delayMsBefore: index === 0 ? delayBeforeMs : frameDelayMs,
    }));
  return { status: 200, headers, frames };
}

// Resend's scripted mock (OTP capture, optional mailbox file) lives in
// ./resend-mock so it stays next to the scripted-provider dispatcher.
export const getScriptedEmail = resendMock.getScriptedEmail;

// ============================================================================
// Shared undici dispatcher
// ============================================================================

type ScriptedResponse = {
  status: number;
  headers: Record<string, string>;
  frames: Array<{ data: string; delayMsBefore?: number }>;
};

type Route = {
  origin: string;
  path: string;
  method: string;
  responder: (rawBody: string) => Promise<ScriptedResponse>;
};

const OPENROUTER_ROUTE: Route = {
  origin: 'https://openrouter.ai',
  path: '/api/v1/chat/completions',
  method: 'POST',
  responder: openRouterResponder,
};

// Text-to-speech: the "audio" is the request's own input text, so a test can decode a clip and
// know exactly which sentence it voices. Not a real mp3, and nothing in the API parses one.
async function openRouterSpeechResponder(rawBody: string): Promise<ScriptedResponse> {
  const body = z.object({ input: z.string() }).parse(rawBody ? JSON.parse(rawBody) : {});
  // A reply that contains this marker makes its clip fail, to exercise the text-only fallback.
  if (body.input.includes('SCRIPT:TTS_FAIL')) {
    return {
      status: 500,
      headers: { 'content-type': 'application/json' },
      frames: [
        { data: JSON.stringify({ error: { code: 500, message: 'Scripted speech failure' } }) },
      ],
    };
  }
  return {
    status: 200,
    headers: {
      'content-type': 'audio/mpeg',
      // Unique across test files too: they run in parallel against one database, and speech runs
      // are unique on this id.
      'x-generation-id': `scripted-speech-${randomUUID()}`,
    },
    frames: [{ data: body.input }],
  };
}

const OPENROUTER_SPEECH_ROUTE: Route = {
  origin: 'https://openrouter.ai',
  path: '/api/v1/audio/speech',
  method: 'POST',
  responder: openRouterSpeechResponder,
};

// Speech-to-text: tests encode a short UTF-8 marker such as SCRIPT:TRANSCRIPT=hello as the audio,
// since the scripted provider cannot decode real audio. Anything else gets a generic transcript.
async function openRouterTranscriptionResponder(rawBody: string): Promise<ScriptedResponse> {
  const body = z
    .object({
      input_audio: z.object({ data: z.string(), format: z.string() }),
      model: z.string(),
    })
    .parse(rawBody ? JSON.parse(rawBody) : {});
  const decoded = Buffer.from(body.input_audio.data, 'base64').toString('utf8');
  if (decoded.includes('SCRIPT:STT_FAIL')) {
    return {
      status: 429,
      headers: { 'content-type': 'application/json' },
      frames: [
        {
          data: JSON.stringify({
            error: { code: 429, message: 'Scripted transcription rate limited' },
          }),
        },
      ],
    };
  }
  const marker = /^SCRIPT:TRANSCRIPT=([\s\S]*)$/.exec(decoded)?.[1]?.trim();
  return {
    status: 200,
    headers: { 'content-type': 'application/json' },
    frames: [
      {
        data: JSON.stringify({
          text: marker ?? `Scripted transcript (${body.input_audio.format})`,
          usage: {
            cost: 0.001,
            input_tokens: 12,
            output_tokens: 4,
            seconds: 1.5,
            total_tokens: 16,
          },
        }),
      },
    ],
  };
}

const OPENROUTER_TRANSCRIPTION_ROUTE: Route = {
  origin: 'https://openrouter.ai',
  path: '/api/v1/audio/transcriptions',
  method: 'POST',
  responder: openRouterTranscriptionResponder,
};

function isAsyncIterable(value: unknown): value is AsyncIterable<unknown> {
  return value != null && typeof value === 'object' && Symbol.asyncIterator in value;
}

async function readDispatchBody(body: unknown): Promise<string> {
  if (body == null) return '';
  if (typeof body === 'string') return body;
  if (Buffer.isBuffer(body)) return body.toString('utf8');
  if (body instanceof Uint8Array) return Buffer.from(body).toString('utf8');
  if (isAsyncIterable(body)) {
    const chunks: Buffer[] = [];
    for await (const chunk of body) {
      if (typeof chunk === 'string' || chunk instanceof Uint8Array) chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks).toString('utf8');
  }
  return '';
}

class ScriptedProvidersDispatcher extends Dispatcher {
  constructor(
    private readonly fallback: Dispatcher,
    private readonly routes: readonly Route[],
  ) {
    super();
  }

  dispatch(options: Dispatcher.DispatchOptions, handler: Dispatcher.DispatchHandler): boolean {
    const origin = typeof options.origin === 'string' ? options.origin : options.origin?.toString();
    const route = this.routes.find(
      (candidate) =>
        candidate.origin === origin &&
        candidate.path === options.path &&
        candidate.method === options.method,
    );
    if (!route) {
      return this.fallback.dispatch(options, handler);
    }
    void this.serve(route, options, handler);
    return true;
  }

  private async serve(
    route: Route,
    options: Dispatcher.DispatchOptions,
    handler: Dispatcher.DispatchHandler,
  ): Promise<void> {
    const mockAgent = new MockAgent();
    mockAgent.disableNetConnect();
    // A cancelled request makes undici call onResponseError while the agent is already closing, so close()
    // can run twice and the second call rejects with ClientDestroyedError. Close once, and swallow
    // that rejection: nothing awaits it, and an unhandled one fails the whole test run.
    let closing: Promise<void> | undefined;
    const closeAgent = () => {
      closing ??= mockAgent.close().catch(() => undefined);
    };

    try {
      const rawBody = await readDispatchBody(options.body);
      const { status, headers, frames } = await route.responder(rawBody);
      const responseBody = frames.map((frame) => frame.data).join('');
      const responseDelay = frames.reduce((total, frame) => total + (frame.delayMsBefore ?? 0), 0);
      const response = mockAgent
        .get(route.origin)
        .intercept({ path: options.path, method: options.method })
        .reply(status, responseBody, { headers });
      if (responseDelay > 0) response.delay(responseDelay);

      const mockHandler = new Proxy(handler, {
        get(target, property) {
          const callback = Reflect.get(target, property, target);
          if (typeof callback !== 'function') return callback;
          if (property === 'onResponseEnd' || property === 'onResponseError') {
            return (...args: unknown[]) => {
              try {
                return callback.apply(target, args);
              } finally {
                closeAgent();
              }
            };
          }
          return callback.bind(target);
        },
      });
      mockAgent.dispatch({ ...options, body: null }, mockHandler);
    } catch (error) {
      handler.onResponseError?.(
        {
          aborted: false,
          paused: false,
          reason: null,
          abort: () => undefined,
          pause: () => undefined,
          resume: () => undefined,
        },
        error instanceof Error ? error : new Error(String(error)),
      );
      closeAgent();
    }
  }

  close(...args: Parameters<Dispatcher['close']>) {
    return this.fallback.close(...args);
  }

  destroy(...args: Parameters<Dispatcher['destroy']>) {
    return this.fallback.destroy(...args);
  }
}

let installedFallback: Dispatcher | null = null;

export function installScriptedProviders(
  options: { ai?: boolean; email?: boolean; mailboxFile?: string } = {},
): () => void {
  const routes: Route[] = [];
  if (options.ai) {
    failedProviderRequests.clear();
    routes.push(OPENROUTER_ROUTE, OPENROUTER_SPEECH_ROUTE, OPENROUTER_TRANSCRIPTION_ROUTE);
  }
  if (options.email) {
    resendMock.resetResendMock(options.mailboxFile ?? null);
    routes.push(resendMock.route);
  }
  if (routes.length === 0) {
    return () => undefined;
  }

  installedFallback = getGlobalDispatcher();
  setGlobalDispatcher(new ScriptedProvidersDispatcher(installedFallback, routes));
  return () => {
    if (installedFallback) setGlobalDispatcher(installedFallback);
    installedFallback = null;
  };
}
