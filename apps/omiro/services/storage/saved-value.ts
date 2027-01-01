import { useSyncExternalStore } from 'react';
import * as z from 'zod';

import { storage, subscribeToStorageKey } from './mmkv';

/**
 * Migrated from Thames `src/settings/savedValue.ts` on the 2027-01-01 rip-up,
 * re-backed from Thames's RNFS JSON files onto Omiro's MMKV storage.
 * Same observable shape: one saved value per key, schema-validated, with an
 * async-compatible get/set (MMKV is sync; the awaits are kept so call sites
 * ported from Thames need no changes).
 */
export function createSavedValue<T>(options: {
  /** MMKV key. Thames's per-file names are folded into the key at call sites. */
  key: string;
  schema: z.ZodType<T>;
  fallback: T;
}) {
  const { key, schema, fallback } = options;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());

  // Cache by raw string: `use()` hands this to useSyncExternalStore, which
  // requires a stable snapshot identity between renders. Re-parsing on every
  // read would mint a fresh object per call and loop React.
  let cachedRaw: string | undefined;
  let cachedValue: T = fallback;

  function read(): T {
    const raw = storage.getString(key);
    if (raw === cachedRaw) {
      return cachedValue;
    }
    cachedRaw = raw;
    if (raw === undefined) {
      cachedValue = fallback;
      return cachedValue;
    }
    try {
      const parsed = schema.safeParse(JSON.parse(raw));
      cachedValue = parsed.success ? parsed.data : fallback;
    } catch {
      cachedValue = fallback;
    }
    return cachedValue;
  }

  return {
    async get(): Promise<T> {
      return read();
    },
    async set(next: T): Promise<void> {
      storage.set(key, JSON.stringify(next));
      emit();
    },
    use(): T {
      return useSyncExternalStore(
        (listener) => {
          listeners.add(listener);
          const unsubscribe = subscribeToStorageKey(key, emit);
          return () => {
            listeners.delete(listener);
            unsubscribe();
          };
        },
        () => read(),
      );
    },
  };
}
