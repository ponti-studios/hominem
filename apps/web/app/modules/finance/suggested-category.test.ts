import { describe, expect, it, vi } from 'vitest';

import { resolveCategoryChoice, suggestedCategoryValue } from './suggested-category';

describe('picking a suggested category', () => {
  it('passes an existing category id straight through without creating anything', async () => {
    const create = vi.fn();
    await expect(resolveCategoryChoice('category-1', create)).resolves.toBe('category-1');
    expect(create).not.toHaveBeenCalled();
  });

  it('creates a suggested category by name, and returns the new id', async () => {
    const create = vi.fn().mockResolvedValue('new-id');
    await expect(resolveCategoryChoice(suggestedCategoryValue('Dining Out'), create)).resolves.toBe(
      'new-id',
    );
    expect(create).toHaveBeenCalledExactlyOnceWith('Dining Out');
  });

  it('keeps a name that itself contains the prefix text intact', async () => {
    const create = vi.fn().mockResolvedValue('id');
    await resolveCategoryChoice(suggestedCategoryValue('Gifts & Donations'), create);
    expect(create).toHaveBeenCalledWith('Gifts & Donations');
  });

  it('fails instead of applying nothing when the new category has no id', async () => {
    await expect(
      resolveCategoryChoice(suggestedCategoryValue('Fuel'), vi.fn().mockResolvedValue(null)),
    ).rejects.toThrow('Could not create this category');
  });

  it('lets a create failure through, so the apply does not run', async () => {
    await expect(
      resolveCategoryChoice(
        suggestedCategoryValue('Fuel'),
        vi.fn().mockRejectedValue(new Error('offline')),
      ),
    ).rejects.toThrow('offline');
  });
});
