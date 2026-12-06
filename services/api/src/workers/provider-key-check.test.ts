import { describe, expect, it, vi } from 'vitest';

import { checkProviderKey } from './provider-key-check';

function run(respond: () => Promise<Response>) {
  const log = { error: vi.fn(), warn: vi.fn() };
  return checkProviderKey('k', log, respond).then(() => log);
}

const json = (body: unknown, status = 200) => Promise.resolve(Response.json(body, { status }));

describe('checkProviderKey', () => {
  it('stays quiet when the key works', async () => {
    const log = await run(() => json({ data: { limit_remaining: 12 } }));
    expect(log.error).not.toHaveBeenCalled();
    expect(log.warn).not.toHaveBeenCalled();
  });

  it('logs a failure when the key is rejected', async () => {
    const log = await run(() => json({ error: { message: 'API key expired.' } }, 401));
    expect(log.error).toHaveBeenCalledWith(
      'provider_key_check_failed',
      expect.objectContaining({ failureType: 'provider.key_check.rejected', statusCode: 401 }),
    );
  });

  it('logs a failure when the key has no credit left', async () => {
    const log = await run(() => json({ data: { limit_remaining: 0 } }));
    expect(log.error).toHaveBeenCalledWith(
      'provider_key_check_failed',
      expect.objectContaining({ failureType: 'provider.key_check.out_of_credit' }),
    );
  });

  it('only warns when OpenRouter can’t be reached', async () => {
    const log = await run(() => Promise.reject(new Error('offline')));
    expect(log.error).not.toHaveBeenCalled();
    expect(log.warn).toHaveBeenCalledWith('provider_key_check_unreachable', expect.anything());
  });
});
