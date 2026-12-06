import { describe, expect, it, vi } from 'vitest';

import { checkProviderKey } from './provider-key-check';

function run(respond: (url: string) => Promise<Response>, managementKey?: string) {
  const log = { error: vi.fn(), warn: vi.fn() };
  return checkProviderKey('k', log, respond, managementKey).then(() => log);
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

  it('logs a failure when the key’s spending cap is used up', async () => {
    const log = await run(() => json({ data: { limit_remaining: 0 } }));
    expect(log.error).toHaveBeenCalledWith(
      'provider_key_check_failed',
      expect.objectContaining({ failureType: 'provider.key_check.key_limit_reached' }),
    );
  });

  it('only warns when OpenRouter can’t be reached', async () => {
    const log = await run(() => Promise.reject(new Error('offline')));
    expect(log.error).not.toHaveBeenCalled();
    expect(log.warn).toHaveBeenCalledWith('provider_key_check_unreachable', expect.anything());
  });

  it('checks the account balance only when a management key is set', async () => {
    const urls: string[] = [];
    const respond = (url: string) => {
      urls.push(url);
      return url.endsWith('/credits')
        ? json({ data: { total_credits: 10, total_usage: 10 } })
        : json({ data: { limit_remaining: null } });
    };
    await run(respond);
    expect(urls).toHaveLength(1);

    const log = await run(respond, 'm');
    expect(log.error).toHaveBeenCalledWith(
      'provider_key_check_failed',
      expect.objectContaining({ failureType: 'provider.credit_check.out_of_credit' }),
    );
  });
});
