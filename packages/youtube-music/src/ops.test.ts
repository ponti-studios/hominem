import { describe, expect, it, vi } from 'vitest';

import {
  callWithRetry,
  harvestFailureMessage,
  isAuthError,
  isYtmCommand,
  trackLine,
  YTM_COMMANDS,
} from './ops.ts';

describe('track shaping (ytm.py track_line)', () => {
  it('shapes a full track', () => {
    expect(
      trackLine({
        title: 'Song',
        artists: 'A, B',
        videoId: 'vid1',
        setVideoId: 'set1',
        duration: '3:12',
      }),
    ).toEqual({
      title: 'Song',
      artists: 'A, B',
      videoId: 'vid1',
      setVideoId: 'set1',
      duration: '3:12',
    });
  });

  it('fills missing fields with null / empty artists', () => {
    const empty = { title: null, artists: '', videoId: null, setVideoId: null, duration: null };
    expect(trackLine({})).toEqual(empty);
    expect(trackLine(null)).toEqual(empty);
  });

  it('keeps title when artists are absent', () => {
    const out = trackLine({ title: 'X', artists: undefined, videoId: 'v' });
    expect(out.artists).toBe('');
    expect(out.title).toBe('X');
  });
});

describe('call() single-retry-on-auth (ytm.py call)', () => {
  it('retries once with a forced client on 401 Unauthorized', async () => {
    const attempts: boolean[] = [];
    const getClient = vi.fn(async (force?: boolean) => {
      attempts.push(force ?? false);
      return {};
    });
    let calls = 0;
    const result = await callWithRetry(async () => {
      calls += 1;
      if (calls === 1) throw new Error('401 Unauthorized');
      return 'ok';
    }, getClient);
    expect(result).toBe('ok');
    expect(attempts).toEqual([false, true]);
  });

  it('retries when the error carries a 403 status', async () => {
    const attempts: boolean[] = [];
    let calls = 0;
    const result = await callWithRetry(
      async () => {
        calls += 1;
        if (calls === 1)
          throw Object.assign(new Error('Server returned HTTP 403'), { status: 403 });
        return 'ok';
      },
      async (force?: boolean) => {
        attempts.push(force ?? false);
        return {};
      },
    );
    expect(result).toBe('ok');
    expect(attempts).toEqual([false, true]);
  });

  it('retries on "not signed in" wording', async () => {
    let calls = 0;
    const result = await callWithRetry(
      async () => {
        calls += 1;
        if (calls === 1) throw new Error('User is not signed in');
        return 'ok';
      },
      async () => ({}),
    );
    expect(result).toBe('ok');
    expect(calls).toBe(2);
  });

  it('rethrows non-auth errors without retrying', async () => {
    const getClient = vi.fn(async () => ({}));
    await expect(
      callWithRetry(async () => {
        throw new Error('boom');
      }, getClient),
    ).rejects.toThrow('boom');
    expect(getClient).toHaveBeenCalledTimes(1);
  });

  it('classifies auth errors from status or message', () => {
    expect(isAuthError(Object.assign(new Error('nope'), { status: 401 }))).toBe(true);
    expect(isAuthError(new Error('Please provide authentication before using this function'))).toBe(
      true,
    );
    expect(isAuthError(new Error('boom'))).toBe(false);
  });
});

describe('harvest failure (ytm.py harvest_cookies)', () => {
  it('formats the failure message as "cookie harvest failed | attempts"', () => {
    expect(harvestFailureMessage(['default search: 1 cookies', '/tmp/Cookies: 0 cookies'])).toBe(
      'cookie harvest failed | default search: 1 cookies | /tmp/Cookies: 0 cookies',
    );
  });
});

describe('usage / unknown command (ytm.py main)', () => {
  it('knows the command set and rejects unknown commands', () => {
    expect(YTM_COMMANDS).toContain('reauth');
    expect(isYtmCommand('playlists')).toBe(true);
    expect(isYtmCommand('delete')).toBe(true);
    expect(isYtmCommand('port')).toBe(true);
    expect(isYtmCommand('bogus')).toBe(false);
    expect(isYtmCommand(undefined)).toBe(false);
  });
});
