import { describe, expect, it } from 'vitest';

import { ChatsRegenerateMessageSchema, ChatsToolCallRespondSchema } from './chats.schema';

describe('chat tool-call response contract', () => {
  it('rejects client-supplied generation identity', () => {
    expect(ChatsToolCallRespondSchema.parse({ approved: true })).toEqual({ approved: true });
    expect(() =>
      ChatsToolCallRespondSchema.parse({ approved: true, generationId: 'client-generated' }),
    ).toThrow();
  });
});

describe('reply model contract', () => {
  it('accepts a replaced id from an older app as its successor', () => {
    const parsed = ChatsRegenerateMessageSchema.parse({
      generationId: '00000000-0000-4000-8000-000000000000',
      replyModel: 'meta/muse-glimmer-30b',
    });
    expect(parsed.replyModel).toBe('meta/muse-glimmer-1.5');
  });
});
