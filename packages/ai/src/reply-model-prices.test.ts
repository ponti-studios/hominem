import { describe, expect, it } from 'vitest';

import { parseReplyModelPrices, replyModelPriceLine } from './reply-model-prices';

describe('parseReplyModelPrices', () => {
  it('converts per-token prices to per-million for listed models only', () => {
    const prices = parseReplyModelPrices({
      data: [
        {
          id: 'anthropic/claude-haiku-5.5',
          pricing: { prompt: '0.000001', completion: '0.000005' },
        },
        { id: 'not/ours', pricing: { prompt: '1', completion: '1' } },
      ],
    });
    expect(Object.keys(prices)).toEqual(['anthropic/claude-haiku-5.5']);
    expect(prices['anthropic/claude-haiku-5.5']?.inputPerMillion).toBeCloseTo(1);
    expect(prices['anthropic/claude-haiku-5.5']?.outputPerMillion).toBeCloseTo(5);
  });

  it('skips a model with a missing price instead of showing it as free', () => {
    expect(
      parseReplyModelPrices({ data: [{ id: 'openai/gpt-6-luna', pricing: { prompt: '0.1' } }] }),
    ).toEqual({});
  });

  it('tolerates an empty list', () => {
    expect(parseReplyModelPrices({})).toEqual({});
  });
});

describe('replyModelPriceLine', () => {
  it('says input and output per million tokens', () => {
    expect(replyModelPriceLine({ inputPerMillion: 1, outputPerMillion: 12.5 })).toBe(
      '$1 in · $12.50 out per 1M tokens',
    );
  });
});
