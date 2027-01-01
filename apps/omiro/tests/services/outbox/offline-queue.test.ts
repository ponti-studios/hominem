import { describe, expect, it } from 'vitest';

import { isStale } from '~/services/chat/outbox/offline-queue';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('isStale', () => {
  it('is not stale before 24 hours', () => {
    expect(isStale({ createdAt: 0 }, DAY_MS - 1)).toBe(false);
  });

  it('is stale strictly after 24 hours', () => {
    expect(isStale({ createdAt: 0 }, DAY_MS)).toBe(false);
    expect(isStale({ createdAt: 0 }, DAY_MS + 1)).toBe(true);
    expect(isStale({ createdAt: 1_000 }, 1_000 + DAY_MS + 1)).toBe(true);
  });
});
