import { describe, expect, it } from 'vitest';

import { STARTER_CATEGORY_NAMES, suggestStarterCategories } from './starter-categories';

describe('starter category suggestions', () => {
  it('suggests every starter name to someone with no categories', () => {
    expect(suggestStarterCategories([])).toEqual([...STARTER_CATEGORY_NAMES]);
  });

  it('leaves out names the user has, ignoring case and surrounding spaces', () => {
    const suggestions = suggestStarterCategories(['  groceries ', 'DINING OUT', 'Rent']);
    expect(suggestions).not.toContain('Groceries');
    expect(suggestions).not.toContain('Dining Out');
    expect(suggestions).toHaveLength(STARTER_CATEGORY_NAMES.length - 2);
  });

  it('keeps near-duplicates apart: Transport is not Transportation', () => {
    expect(suggestStarterCategories(['Transport'])).toContain('Transportation');
  });

  it('never suggests the two names the picker hides', () => {
    const lower = STARTER_CATEGORY_NAMES.map((name) => name.toLowerCase());
    expect(lower).not.toContain('uncategorized');
    expect(lower).not.toContain('adjustments');
    expect(lower).not.toContain('adjustment');
  });

  it('has no duplicate names', () => {
    const lower = STARTER_CATEGORY_NAMES.map((name) => name.toLowerCase());
    expect(new Set(lower).size).toBe(lower.length);
  });
});
