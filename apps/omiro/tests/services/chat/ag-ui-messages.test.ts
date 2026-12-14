import { MessageSchema } from '@ag-ui/core/schemas';
import type { ChatMessageItem } from '@hominem/chat';
import { describe, expect, it } from 'vitest';

import {
  appendTextDelta,
  startAssistantMessage,
  toAgUiMessages,
} from '~/services/chat/ag-ui-messages';

const base = {
  chatId: 'chat-1',
  createdAt: '2026-12-12T00:00:00.000Z',
  toolCalls: null,
  message: '',
};

function item(overrides: Pick<ChatMessageItem, 'id' | 'role'> & Partial<ChatMessageItem>) {
  return { ...base, ...overrides } satisfies ChatMessageItem;
}

describe('toAgUiMessages', () => {
  it('maps plain user, system and assistant rows', () => {
    const messages = toAgUiMessages([
      item({ id: 's1', role: 'system', message: 'be brief' }),
      item({ id: 'u1', role: 'user', message: 'hi' }),
      item({ id: 'a1', role: 'assistant', message: 'hello' }),
    ]);
    expect(messages).toEqual([
      { id: 's1', role: 'system', content: 'be brief' },
      { id: 'u1', role: 'user', content: 'hi' },
      { id: 'a1', role: 'assistant', content: 'hello' },
    ]);
  });

  it('turns tool calls into OpenAI-style calls with JSON string arguments', () => {
    const [assistant] = toAgUiMessages([
      item({
        id: 'a1',
        role: 'assistant',
        message: '',
        toolCalls: [
          {
            type: 'tool-call',
            toolCallId: 'call_1',
            toolName: 'get_weather',
            args: { location: 'New York' },
          },
        ],
      }),
    ]);
    expect(assistant).toEqual({
      id: 'a1',
      role: 'assistant',
      toolCalls: [
        {
          id: 'call_1',
          type: 'function',
          function: { name: 'get_weather', arguments: '{"location":"New York"}' },
        },
      ],
    });
  });

  it('puts reasoning in its own message ahead of the assistant message', () => {
    const messages = toAgUiMessages([
      item({ id: 'a1', role: 'assistant', message: 'answer', reasoning: 'thinking' }),
    ]);
    expect(messages.map((m) => m.role)).toEqual(['reasoning', 'assistant']);
    expect(messages[0]).toEqual({ id: 'a1:reasoning', role: 'reasoning', content: 'thinking' });
  });

  it('sends images and audio as typed content parts', () => {
    const [user] = toAgUiMessages([
      item({
        id: 'u1',
        role: 'user',
        message: 'look',
        images: [{ id: 'f1', url: 'https://cdn.test/p.jpg' }],
        audio: { url: 'https://cdn.test/v.m4a', mimeType: 'audio/mp4' },
      }),
    ]);
    expect(user).toEqual({
      id: 'u1',
      role: 'user',
      content: [
        { type: 'text', text: 'look' },
        { type: 'image', source: { type: 'url', value: 'https://cdn.test/p.jpg' } },
        {
          type: 'audio',
          source: { type: 'url', value: 'https://cdn.test/v.m4a', mimeType: 'audio/mp4' },
        },
      ],
    });
  });

  it('skips streaming overlay rows', () => {
    const messages = toAgUiMessages([
      item({ id: 'streaming-g1', role: 'assistant', isStreaming: true }),
    ]);
    expect(messages).toEqual([]);
  });

  it('produces messages that pass the AG-UI schema', () => {
    for (const message of toAgUiMessages([
      item({ id: 'u1', role: 'user', message: 'hi' }),
      item({ id: 'a1', role: 'assistant', message: 'ok', reasoning: 'why' }),
    ])) {
      expect(MessageSchema.safeParse(message).success).toBe(true);
    }
  });
});

describe('appendTextDelta', () => {
  it('builds assistant text from deltas without mutating the input', () => {
    const start = startAssistantMessage('a1');
    const next = appendTextDelta(appendTextDelta(start, 'Hel'), 'lo');
    expect(next.content).toBe('Hello');
    expect(start.content).toBe('');
  });
});
