import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ importRulebook: vi.fn() }));
vi.mock('../../../../application/finance.rulings.service', () => ({
  importReferenceRulebook: mocks.importRulebook,
}));

import { createToolRegistry } from '../../../tool-registry';
import { financeRulingsSlice } from './index';

describe('finance rulings MCP slice', () => {
  it('imports a reference rulebook for the caller with finance write scope', async () => {
    mocks.importRulebook.mockResolvedValue({ id: 'rulebook-1', fingerprint: 'reference-v1' });
    const registry = createToolRegistry([financeRulingsSlice]);
    expect(registry.listToolsForScopes(['finance:read'])).toEqual([]);
    const input = {
      fingerprint: 'reference-v1',
      rulebook: {
        categories: ['Food'],
        tags: ['Coffee'],
        merchantRules: [],
        categoryRules: [],
        tagRules: [],
        coffeePatterns: ['coffee'],
      },
    };

    await expect(
      registry.callTool('owner-1', 'finance_rulings_import_reference_rulebook', input),
    ).resolves.toMatchObject({
      structuredContent: { id: 'rulebook-1', fingerprint: 'reference-v1' },
    });
    expect(mocks.importRulebook).toHaveBeenCalledWith('owner-1', input);
  });
});
