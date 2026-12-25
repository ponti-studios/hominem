import type { ChatMessages } from '@openrouter/sdk/models';
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_MAX_OUTPUT_TOKENS,
  getMaxOutputTokens,
  hitOutputCap,
  normalizeReplyLength,
  REPLY_LENGTHS,
  withLengthReminder,
} from './reply-profile';

describe('withLengthReminder', () => {
  const messages: ChatMessages[] = [
    { role: 'system', content: 'sys' },
    { role: 'user', content: 'Hello' },
  ];

  it('appends the reminder to the last user message without mutating the input', () => {
    const result = withLengthReminder(messages, 'brief');
    expect(result.at(-1)).toEqual({
      role: 'user',
      content: `Hello\n\n${REPLY_LENGTHS.brief.reminder}`,
    });
    expect(messages.at(-1)).toEqual({ role: 'user', content: 'Hello' });
  });

  it('adds nothing to the message at the standard length, which has no word target', () => {
    expect(withLengthReminder(messages, 'standard')).toBe(messages);
    expect(REPLY_LENGTHS.standard.guidance).not.toMatch(/\bwords\b|hundred/);
  });

  it('leaves the conversation alone with no length or no trailing user turn', () => {
    expect(withLengthReminder(messages, undefined)).toBe(messages);
    const endsOnAssistant: ChatMessages[] = [...messages, { role: 'assistant', content: 'Hi' }];
    expect(withLengthReminder(endsOnAssistant, 'deep')).toBe(endsOnAssistant);
  });
});

describe('normalizeReplyLength', () => {
  it('accepts the current ids and maps the legacy short, medium, and long ids', () => {
    expect(normalizeReplyLength('brief')).toBe('brief');
    expect(normalizeReplyLength('standard')).toBe('standard');
    expect(normalizeReplyLength('deep')).toBe('deep');
    expect(normalizeReplyLength('short')).toBe('brief');
    expect(normalizeReplyLength('medium')).toBe('standard');
    expect(normalizeReplyLength('long')).toBe('deep');
  });

  it('returns undefined for anything else', () => {
    expect(normalizeReplyLength('huge')).toBeUndefined();
    expect(normalizeReplyLength('')).toBeUndefined();
    expect(normalizeReplyLength(undefined)).toBeUndefined();
  });
});

describe('getMaxOutputTokens', () => {
  it('is generous by default so reasoning has room', () => {
    expect(getMaxOutputTokens('openai/gpt-6-luna')).toBe(DEFAULT_MAX_OUTPUT_TOKENS);
    expect(DEFAULT_MAX_OUTPUT_TOKENS).toBeGreaterThanOrEqual(16_000);
  });

  it('applies provider overrides by model prefix', () => {
    expect(getMaxOutputTokens('meta/muse-spark-1.3-contributor')).toBe(1_600);
  });
});

describe('hitOutputCap', () => {
  it('recognises both providers spellings of a cap hit', () => {
    expect(hitOutputCap(['length'])).toBe(true);
    expect(hitOutputCap(['max_output_tokens'])).toBe(true);
    expect(hitOutputCap(['stop'])).toBe(false);
    expect(hitOutputCap([])).toBe(false);
  });
});
