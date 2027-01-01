import { describe, expect, it, vi } from 'vitest';
import * as z from 'zod';

import { mockMmkvModule } from '../../mocks/mmkv';

vi.mock('~/services/storage/mmkv', () => mockMmkvModule());

const { createSavedValue } = await import('~/services/storage/saved-value');
const { storage } = await import('~/services/storage/mmkv');

describe('createSavedValue (MMKV-backed)', () => {
  it('falls back when nothing is stored', async () => {
    const value = createSavedValue({ key: 'sv_test_missing', schema: z.boolean(), fallback: true });
    expect(await value.get()).toBe(true);
  });

  it('round-trips a set value through storage', async () => {
    const value = createSavedValue({
      key: 'sv_test_roundtrip',
      schema: z.boolean(),
      fallback: true,
    });
    await value.set(false);
    expect(storage.getString('sv_test_roundtrip')).toBe('false');
    expect(await value.get()).toBe(false);
  });

  it('falls back on corrupt JSON and on schema mismatch', async () => {
    const value = createSavedValue({
      key: 'sv_test_corrupt',
      schema: z.enum(['blue', 'rainbow']),
      fallback: 'blue',
    });
    storage.set('sv_test_corrupt', '{not json');
    expect(await value.get()).toBe('blue');
    storage.set('sv_test_corrupt', JSON.stringify('green'));
    expect(await value.get()).toBe('blue');
  });

  it('returns the same object identity for unchanged raw values (stable snapshot)', async () => {
    const value = createSavedValue({
      key: 'sv_test_identity',
      schema: z.record(z.string(), z.string()),
      fallback: {},
    });
    await value.set({ a: 'one' });
    const first = await value.get();
    const second = await value.get();
    expect(second).toBe(first);
  });
});
