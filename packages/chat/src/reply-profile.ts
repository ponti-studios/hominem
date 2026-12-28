interface LengthReminderMessage {
  role: string;
  content?: unknown;
}

export const REPLY_LENGTH_IDS = ['brief', 'standard', 'deep'] as const;

export type ReplyLengthId = (typeof REPLY_LENGTH_IDS)[number];

export type ReplyLengthProfile = {
  name: string;
  note: string;
  guidance: string;
  reminder?: string;
  targetWords: { min: number; max: number };
};

const NOT_SET_BY_EARLIER_REPLIES = 'Earlier replies in this conversation do not set the length.';

export const REPLY_LENGTHS: Record<ReplyLengthId, ReplyLengthProfile> = {
  brief: {
    name: 'Brief',
    note: 'A few sentences · ~20 seconds',
    guidance: `Keep every answer to one to three short sentences, under fifty words, about twenty seconds when spoken. ${NOT_SET_BY_EARLIER_REPLIES}`,
    reminder: '(Answer in one to three short sentences, under fifty words.)',
    targetWords: { min: 1, max: 50 },
  },
  standard: {
    name: 'Standard',
    note: 'Fits the question',
    guidance: `Match the length to the question. A simple question gets one or two sentences. When you need something from the user before you can answer, such as their location, ask for it in one sentence and stop. Write more only when the question needs explaining or the user asks for detail, and never pad. ${NOT_SET_BY_EARLIER_REPLIES}`,
    targetWords: { min: 1, max: 450 },
  },
  deep: {
    name: 'Deep dive',
    note: 'About 10 minutes or more',
    guidance: `Give an extended, in-depth spoken talk that runs at least ten minutes when read aloud, which is at least sixteen hundred words. Give it a clear arc: set up the question, explore it from several angles with concrete examples, and finish with a real conclusion. Keep going until you have covered the topic thoroughly. Do not summarize, rush, or stop early. ${NOT_SET_BY_EARLIER_REPLIES}`,
    reminder: '(Give the full in-depth answer, at least 1,600 words.)',
    targetWords: { min: 1600, max: 3000 },
  },
};

export const DEFAULT_REPLY_LENGTH: ReplyLengthId = 'standard';

const LEGACY_REPLY_LENGTHS: Partial<Record<string, ReplyLengthId>> = {
  short: 'brief',
  medium: 'standard',
  long: 'deep',
};

export function normalizeReplyLength(value: string | null | undefined): ReplyLengthId | undefined {
  if (!value) return undefined;
  return REPLY_LENGTH_IDS.find((id) => id === value) ?? LEGACY_REPLY_LENGTHS[value];
}

export function withLengthReminder<Message extends LengthReminderMessage>(
  messages: Message[],
  length: ReplyLengthId | undefined,
): Message[] {
  const reminder = length && REPLY_LENGTHS[length].reminder;
  if (!reminder) return messages;
  const last = messages[messages.length - 1];
  if (!last || last.role !== 'user' || typeof last.content !== 'string') return messages;
  return [...messages.slice(0, -1), { ...last, content: `${last.content}\n\n${reminder}` }];
}

export const DEFAULT_MAX_OUTPUT_TOKENS = 32_000;

const MAX_OUTPUT_TOKEN_OVERRIDES: readonly { prefix: string; maxTokens: number }[] = [
  { prefix: 'meta/muse-spark-1.3', maxTokens: 1_600 },
];

export function getMaxOutputTokens(model: string): number {
  return (
    MAX_OUTPUT_TOKEN_OVERRIDES.find((entry) => model.startsWith(entry.prefix))?.maxTokens ??
    DEFAULT_MAX_OUTPUT_TOKENS
  );
}

export function hitOutputCap(finishReasons: readonly string[]): boolean {
  return finishReasons.some((reason) => reason === 'length' || reason === 'max_output_tokens');
}

export const REPLY_STYLE_IDS = ['partner', 'friend', 'straight'] as const;

export type ReplyStyleId = (typeof REPLY_STYLE_IDS)[number];

export type ReplyStyleProfile = {
  name: string;
  note: string;
  guidance: string;
};

export const REPLY_STYLES: Record<ReplyStyleId, ReplyStyleProfile> = {
  partner: {
    name: 'Thinking partner',
    note: 'Curious · explores ideas',
    guidance:
      'REPLY STYLE: You are a thoughtful, curious discussion partner. Explore ideas with the user, offer angles they may not have considered, and follow tangents that matter.',
  },
  friend: {
    name: 'Warm friend',
    note: 'Relaxed · plain, friendly words',
    guidance:
      'REPLY STYLE: You are a warm, relaxed friend. Be encouraging and genuine, use plain everyday words, and keep a light touch of humor where it fits.',
  },
  straight: {
    name: 'Straight talker',
    note: 'Direct · no flattery',
    guidance:
      'REPLY STYLE: You are a direct, candid advisor. Say what you actually think, point out weak reasoning or blind spots politely but plainly, and skip flattery and filler.',
  },
};

export const DEFAULT_REPLY_STYLE: ReplyStyleId = 'partner';
