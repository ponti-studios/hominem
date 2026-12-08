import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ latest: vi.fn(), save: vi.fn() }));
vi.mock('@hominem/db/core', () => ({ db: {} }));
vi.mock('@hominem/db/finance', () => ({
  FinanceRulingRepository: { latestRulebook: mocks.latest, saveReferenceRulebook: mocks.save },
}));

import { getCurrentRulebook, importReferenceRulebook } from './finance.rulings.service';

const rulebook = {
  categories: ['Food'],
  tags: ['Coffee'],
  merchantRules: [{ merchant: 'coffee house', category: 'Food', tags: [] }],
  categoryRules: [],
  tagRules: [],
  coffeePatterns: [],
};

describe('finance rulebook', () => {
  beforeEach(() => {
    mocks.latest.mockReset().mockResolvedValue(null);
    mocks.save.mockReset().mockResolvedValue('rulebook-1');
  });

  it('returns the caller’s latest rulebook', async () => {
    mocks.latest.mockResolvedValue({ fingerprint: 'live-1', contents: rulebook });

    await expect(getCurrentRulebook('owner-1')).resolves.toEqual({ rulebook });
    expect(mocks.latest).toHaveBeenCalledWith(expect.anything(), 'owner-1');
  });

  it('returns no rulebook for someone who has not saved one', async () => {
    await expect(getCurrentRulebook('owner-1')).resolves.toEqual({ rulebook: null });
  });

  it('imports a validated reference rulebook for the caller', async () => {
    await expect(
      importReferenceRulebook('owner-1', { fingerprint: 'reference-v1', rulebook }),
    ).resolves.toEqual({ id: 'rulebook-1', fingerprint: 'reference-v1' });
    expect(mocks.save).toHaveBeenCalledWith(expect.anything(), 'owner-1', 'reference-v1', rulebook);
  });
});
