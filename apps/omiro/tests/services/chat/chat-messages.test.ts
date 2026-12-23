import { describe, expect, it } from 'vitest';

import { CHAT_MESSAGES_LIMIT, toMessageOutput } from '~/services/chat/use-chat-messages';

describe('chat messages', () => {
  it('keeps the mobile fetch limit aligned with the shared query key default', () => {
    expect(CHAT_MESSAGES_LIMIT).toBe(50);
  });

  it('keeps the cards the server sent with a reply', () => {
    const reply = {
      id: 'm1',
      chatId: 'c1',
      userId: 'u1',
      role: 'assistant' as const,
      content: 'You spent $12.',
      files: null,
      toolCalls: null,
      reasoning: null,
      parentMessageId: null,
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
    };
    const block = { type: 'list', fallback: 'Groceries' };

    expect(toMessageOutput({ ...reply, blocks: [block] })?.blocks).toEqual([block]);
    expect(toMessageOutput(reply)).not.toHaveProperty('blocks');
  });
});
