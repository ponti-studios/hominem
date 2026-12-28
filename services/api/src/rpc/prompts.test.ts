import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { REPLY_LENGTHS, REPLY_STYLES } from '@hominem/chat/reply-profile';
import { describe, expect, it } from 'vitest';

import { labelUtcDate, type ChatResponseLength } from '../chat/chat-prompts';
import {
  buildChatSystemPrompt,
  CHAT_ASSISTANT_PROMPT,
  CHAT_TO_NOTE_PROMPT,
  getCurrentUtcDate,
  TIME_BLOCK_EXTRACTION_PROMPT,
} from './prompts';

describe('chat assistant personality', () => {
  it('asks for a warm, lively personality that stays respectful', () => {
    expect(CHAT_ASSISTANT_PROMPT).toContain('sharp, warm, and genuinely fun to talk to');
    expect(CHAT_ASSISTANT_PROMPT).toContain('Have a real personality');
    expect(CHAT_ASSISTANT_PROMPT).toContain('celebrate it with real enthusiasm');
    expect(CHAT_ASSISTANT_PROMPT).toContain('Correct flawed reasoning clearly');
    expect(CHAT_ASSISTANT_PROMPT).toContain('Do not mirror profanity, anger, or intensity');
    expect(CHAT_ASSISTANT_PROMPT).toContain('Never mock, shame, patronize, or use sarcasm');
  });

  it('formats timed plans as trailing time blocks the chat app can render natively', () => {
    expect(CHAT_ASSISTANT_PROMPT).toContain('H:MM–H:MM');
    expect(CHAT_ASSISTANT_PROMPT).toContain('**Why this time:** <one sentence>');
    expect(CHAT_ASSISTANT_PROMPT).toContain('Put nothing after the blocks except that line.');
  });

  it('does not instruct the assistant to be sarcastic or imitate familiarity', () => {
    expect(CHAT_ASSISTANT_PROMPT).not.toContain('slightly sarcastic');
    expect(CHAT_ASSISTANT_PROMPT).not.toContain('best friend of 30 years');
    expect(CHAT_ASSISTANT_PROMPT).not.toContain('Match the user’s intensity');
  });

  it('appends the selected reply style, and leaves the prompt alone without one', () => {
    expect(buildChatSystemPrompt(undefined, undefined, 'straight')).toContain(
      REPLY_STYLES.straight.guidance,
    );
    expect(buildChatSystemPrompt(undefined, undefined, 'straight')).not.toContain(
      REPLY_STYLES.friend.guidance,
    );
    expect(buildChatSystemPrompt('brief', undefined, 'friend')).toContain(
      REPLY_STYLES.friend.guidance,
    );
    expect(buildChatSystemPrompt()).not.toContain('REPLY STYLE:');
  });

  it('makes default brevity explicit and appends each selected length mode', () => {
    expect(CHAT_ASSISTANT_PROMPT).toContain('the way a sharp friend replies to a text message');
    // Models cannot count characters; the default must not promise a numeric limit.
    expect(CHAT_ASSISTANT_PROMPT).not.toMatch(/\b\d+ characters\b/);
    expect(CHAT_ASSISTANT_PROMPT).toContain(
      'No lists, menus of options, headers, context nobody asked for, action plans, generic reassurance',
    );
    expect(buildChatSystemPrompt()).toContain(CHAT_ASSISTANT_PROMPT);
    expect(buildChatSystemPrompt()).toMatch(/CURRENT DATE \(UTC\): \d{4}-\d{2}-\d{2}/);

    const lengths: ChatResponseLength[] = ['brief', 'standard', 'deep'];
    expect([...lengths].sort()).toEqual(Object.keys(REPLY_LENGTHS).sort());
    for (const length of lengths) {
      const prompt = buildChatSystemPrompt(length);
      expect(prompt).toContain(CHAT_ASSISTANT_PROMPT);
      expect(prompt).toContain(REPLY_LENGTHS[length].guidance);
    }
  });

  it('keeps the chat prompt snapshot aligned with production', () => {
    const messages: Array<{ role: string; content: string }> = JSON.parse(
      readFileSync(
        resolve(import.meta.dirname, '../../../evals/chat/assistant/system-prompt.json'),
        'utf8',
      ),
    );
    expect(
      messages
        .filter((message) => message.role === 'system')
        .map((message) =>
          message.content.replace('{{current_date}}', labelUtcDate(getCurrentUtcDate())),
        )
        .join('\n\n'),
    ).toBe(buildChatSystemPrompt(undefined, getCurrentUtcDate()));
  });
});

describe('time-block extraction prompt', () => {
  it('keeps the time-block snapshot aligned with production', () => {
    const messages: Array<{ role: string; content: string }> = JSON.parse(
      readFileSync(
        resolve(import.meta.dirname, '../../../evals/scheduling/time-block/system-prompt.json'),
        'utf8',
      ),
    );
    const system = messages.find((message) => message.role === 'system')?.content;
    expect(system?.endsWith(TIME_BLOCK_EXTRACTION_PROMPT)).toBe(true);
  });
});

describe('chat-to-note transform prompt', () => {
  it('frames the input as a transcript to transform, not text to edit', () => {
    expect(CHAT_TO_NOTE_PROMPT).toContain('"User:" and "Assistant:" turns');
    expect(CHAT_TO_NOTE_PROMPT).toContain("Write one continuous document in the user's own voice");
  });

  it('forbids inventing facts and requires flagging unresolved threads', () => {
    expect(CHAT_TO_NOTE_PROMPT).toContain('Do not invent facts');
    expect(CHAT_TO_NOTE_PROMPT).toContain('say so plainly rather than resolving it yourself');
  });

  it('never emits a title, since the app sets it separately', () => {
    expect(CHAT_TO_NOTE_PROMPT).toContain('Do not add a title, heading, or front matter');
  });
});
