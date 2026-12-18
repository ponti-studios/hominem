import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  clearOutboxAccount,
  registerOutboxClearHandler,
} from '~/services/outbox/expo/outbox-session';

describe('outbox session cleanup', () => {
  afterEach(() => {
    registerOutboxClearHandler(null);
    vi.clearAllMocks();
  });

  it('forwards account cleanup to the registered runtime handler', async () => {
    const clear = vi.fn(async () => undefined);
    registerOutboxClearHandler(clear);

    await clearOutboxAccount('account-1');

    expect(clear).toHaveBeenCalledWith('account-1');
  });

  it('is a safe no-op before the outbox runtime exists', async () => {
    registerOutboxClearHandler(null);
    await expect(clearOutboxAccount('account-1')).resolves.toBeUndefined();
  });
});
