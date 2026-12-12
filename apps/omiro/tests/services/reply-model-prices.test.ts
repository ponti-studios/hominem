import { describe, expect, it, vi } from 'vitest';

import { mockMmkvModule } from '../mocks/mmkv';

vi.mock('~/services/storage/mmkv', () => mockMmkvModule());

const { cachedReplyModelPrices } = await import('~/services/chat/reply-model-prices');
const { storage } = await import('~/services/storage/mmkv');

describe('cachedReplyModelPrices', () => {
  it('has no prices before the first fetch', () => {
    expect(cachedReplyModelPrices()).toEqual({});
  });

  it('reads back saved prices and ignores a corrupt entry', () => {
    storage.set(
      'chat_reply_model_prices',
      JSON.stringify({ 'openai/gpt-6-luna': { inputPerMillion: 1, outputPerMillion: 2 } }),
    );
    expect(cachedReplyModelPrices()['openai/gpt-6-luna']?.outputPerMillion).toBe(2);
    storage.set('chat_reply_model_prices', '{nope');
    expect(cachedReplyModelPrices()).toEqual({});
  });
});
