// How a chat turn is routed to tools: the model router's request and the keyword fallback.
// Kept free of env, database and SDK imports so services/evals can benchmark the real thing.
import { z } from 'zod';

import { CAPABILITIES, type Capability } from '../application/capability-domains';

// The router only decides which *extra* capabilities a turn needs. It is a
// classifier, so it will sometimes misjudge a request (e.g. "add a task" is a write,
// not a lookup). If it were the only source of tools, a misjudgment would leave the
// model with nothing to call and it would narrate an action it cannot take. These
// everyday capabilities are therefore always exposed, with toolChoice left on 'auto'.
export const CORE_CAPABILITIES: readonly Capability[] = ['task', 'notes', 'memory'];

type ChatRoute = {
  capabilities: Capability[];
  requiresLookup: boolean;
  requiresWebSearch: boolean;
};

export const capabilityPlanSchema = z.object({
  capabilities: z.array(z.enum(CAPABILITIES)).max(CAPABILITIES.length),
  requiresLookup: z.boolean(),
  requiresWebSearch: z.boolean().default(false),
});

export const ROUTING_PROMPT = `Classify the latest user request for tool routing.

The messages before it, if any, only show what it refers to. A follow-up about something in the user's saved data is still a request about that data: "which one was the biggest?" after a question about spending needs the same capability. A new subject is classified on its own.

Use requiresLookup=true for any request that reads or changes the user's own saved Hominem data: looking something up, listing or searching it, or creating, updating, completing, or deleting a record. "Add a task", "remind me to", "note that", and "what is on my list" all qualify. Select every relevant private capability; when ambiguous, include each plausible capability.

Use requiresWebSearch=true for current or time-sensitive public facts, live schedules and scores, recent events, prices, rates, weather, or requests to verify information. Such requests must use web search even if the wording is ambiguous.

Use requiresLookup=false and requiresWebSearch=false for general knowledge, writing, conversation, and stable public facts. Never select a private capability merely because it could be useful.

Capabilities:
- career: jobs, applications, work history, resumes, projects
- collections: collections and collection invitations
- finance: accounts, transactions, spending, budgets, net worth
- health: workouts, sleep, health records
- media: movies, music, watchlist
- memory: remembered facts and preferences
- notes: notes and journal entries
- people: contacts and relationships
- places: saved places, place lists (including named trip or restaurant lists), place-list collaborators and invitations, and visits to saved places
- possessions: belongings and containers
- social: social interactions and conversations
- tags: tags
- task: tasks, reminders and to-dos
- travel: trips, flights, hotels, travel history, travel wishlists and residences`;

/** The router call's fixed settings: everything but the model, reasoning effort and messages. */
export const ROUTING_REQUEST = {
  schema: capabilityPlanSchema,
  schemaName: 'chat_capability_plan',
  temperature: 0,
  maxCompletionTokens: 120,
};

// Enough to say what a follow-up is about, without paying to send a whole reply again.
const ROUTING_CONTEXT_CHARS = 500;

/**
 * What the router reads: the latest request, and the exchange before it so that a follow-up which
 * names nothing can still be placed. Tool calls and their results are left out.
 */
export function routingMessages(
  messages: ReadonlyArray<{ role: string; content?: unknown }>,
): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  const said: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const { role, content } of messages) {
    if ((role === 'user' || role === 'assistant') && typeof content === 'string' && content) {
      said.push({ role, content });
    }
  }
  const roles = said.map((message) => message.role);
  const latest = roles.lastIndexOf('user');
  const previous = roles.slice(0, Math.max(latest, 0)).lastIndexOf('user');
  const context = previous === -1 ? [] : said.slice(previous, latest);
  return [
    { role: 'system', content: ROUTING_PROMPT },
    ...context.map(({ role, content }) => ({
      role,
      content: content.slice(0, ROUTING_CONTEXT_CHARS),
    })),
    ...said.slice(latest === -1 ? said.length : latest, latest + 1),
  ];
}

export function latestUserText(
  messages: ReadonlyArray<{ role: string; content?: unknown }>,
): string {
  const latest = [...messages].reverse().find((message) => message.role === 'user');
  return typeof latest?.content === 'string' ? latest.content : '';
}

const CURRENT_PUBLIC_FACT_PATTERN =
  /\b(current|today|tonight|tomorrow|next|latest|recent|schedule|score|scores|price|rate|weather|when do|what time|verify)\b/;

const CAPABILITY_TERMS: ReadonlyArray<readonly [Capability, readonly string[]]> = [
  ['memory', ['memory', 'remember', 'forgotten', 'preference']],
  ['travel', ['travel', 'trip', 'flight', 'hotel', 'visit']],
  ['career', ['career', 'job', 'application', 'work experience', 'resume']],
  ['collections', ['collection', 'invite']],
  [
    'finance',
    [
      'finance',
      'transaction',
      'spending',
      'spend',
      'expense',
      'merchant',
      'net worth',
      'money',
      'checking',
      'savings',
      'account',
      'balance',
      'bank',
      'cash',
      'income',
      'salary',
      'budget',
      'runway',
    ],
  ],
  ['health', ['health', 'workout', 'sleep']],
  ['media', ['media', 'music', 'watch', 'listen']],
  ['notes', ['note', 'journal', 'wrote down']],
  ['people', ['person', 'people', 'contact']],
  ['possessions', ['possession', 'belonging', 'inventory', 'container', 'gear', 'stuff']],
  [
    'places',
    [
      'place',
      'restaurant',
      'cafe',
      'coffee',
      'bakery',
      'venue',
      'address',
      'bookmark',
      'saved spot',
      'saved place',
      'place list',
      'list of places',
      'create a list',
      'visit',
      'visit log',
      'log a visit',
      'logged a visit',
      'logged visit',
      'invite',
      'invitation',
      'recommendation list',
      'favourite place',
      'favorite place',
    ],
  ],
  ['social', ['social', 'conversation']],
  ['tags', ['tag', 'untag']],
  ['task', ['task', 'to-do', 'todo', 'checklist', 'reminder']],
];

/** Routing without a model call, for models that cannot return the router's structured output. */
export function keywordRoute(text: string): ChatRoute {
  const content = text.toLowerCase();
  const matches = new Set<Capability>();
  for (const [capability, needles] of CAPABILITY_TERMS) {
    if (needles.some((needle) => content.includes(needle))) matches.add(capability);
  }
  // Muse cannot reliably emit the structured router response. When phrasing
  // is personal but does not match a domain term, expose the complete catalog
  // so the generation model must ground its answer instead of guessing.
  if (
    matches.size === 0 &&
    /\b(my|mine|i|me|do i|what do i|how much|where have i|have i)\b/.test(content)
  ) {
    for (const capability of CAPABILITIES) matches.add(capability);
  }
  return {
    capabilities: [...matches],
    requiresLookup: matches.size > 0,
    requiresWebSearch: CURRENT_PUBLIC_FACT_PATTERN.test(content),
  };
}
