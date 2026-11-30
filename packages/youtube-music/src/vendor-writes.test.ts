/**
 * Vendored write-path checks (trimmed from upstream's
 * `test/unit/endpoints.test.ts`): the write bodies, the guard rails, and the
 * "a write is never retried" invariant the connector relies on.
 */
import { describe, expect, it } from 'vitest';

import { YTMusic } from './vendor/client.ts';
import { YTMusicServerError, YTMusicUserError } from './vendor/errors.ts';
import type { FetchLike } from './vendor/http.ts';

interface Recorded {
  url: string;
  body: unknown;
}

const fakeFetch = (
  respond: (request: Recorded) => Response,
): FetchLike & { requests: Recorded[] } => {
  const requests: Recorded[] = [];
  const fn = (async (input: string, init: RequestInit) => {
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
    const request = { url: input, body };
    requests.push(request);
    return respond(request);
  }) as FetchLike & { requests: Recorded[] };
  fn.requests = requests;
  return fn;
};

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

const AUTH = {
  cookie: '__Secure-3PAPISID=sap',
  'x-goog-authuser': '0',
  origin: 'https://music.youtube.com',
};

const clientWith = (respond: (request: Recorded) => Response) => {
  const fetch = fakeFetch(respond);
  return { ytm: new YTMusic({ auth: AUTH, visitorData: 'V', fetch, retry: 2 }), fetch };
};

describe('vendored write paths', () => {
  it('creates a playlist, strips HTML from the description, and sends no retry', async () => {
    const { ytm, fetch } = clientWith(() => json({ playlistId: 'PLnew' }));
    expect(await ytm.createPlaylist('title', '<b>bold</b> & more')).toBe('PLnew');
    expect(fetch.requests).toHaveLength(1);
    expect(fetch.requests[0]!.url).toContain('/youtubei/v1/playlist/create');
    expect(fetch.requests[0]!.body).toMatchObject({
      title: 'title',
      description: 'bold & more',
      privacyStatus: 'PRIVATE',
    });
  });

  it('rejects a title YouTube Music cannot store', async () => {
    const { ytm } = clientWith(() => json({}));
    await expect(ytm.createPlaylist('bad >', '')).rejects.toThrow(YTMusicUserError);
  });

  it('rejects duplicate videoIds unless duplicates are allowed', async () => {
    const { ytm, fetch } = clientWith(() => json({ status: 'STATUS_SUCCEEDED' }));
    await expect(ytm.addPlaylistItems('PL1', { videoIds: ['a', 'a'] })).rejects.toThrow(
      /Duplicate videoIds/,
    );
    expect(fetch.requests).toHaveLength(0);

    await ytm.addPlaylistItems('PL1', { videoIds: ['a', 'a'], duplicates: true });
    expect(fetch.requests).toHaveLength(1);
  });

  it('refuses to remove tracks without a setVideoId', async () => {
    const { ytm, fetch } = clientWith(() => json({}));
    await expect(ytm.removePlaylistItems('PL1', [{ videoId: 'v' }])).rejects.toThrow(
      /setVideoId is missing/,
    );
    expect(fetch.requests).toHaveLength(0);
  });

  it('does not retry a failed write even with retries enabled', async () => {
    const { ytm, fetch } = clientWith(() => json({ error: { message: 'boom' } }, 500));
    await expect(ytm.addPlaylistItems('PL1', { videoIds: ['a'] })).rejects.toThrow(
      YTMusicServerError,
    );
    expect(fetch.requests).toHaveLength(1);
  });

  it('requires auth for library reads', async () => {
    const ytm = new YTMusic({ visitorData: 'V', fetch: fakeFetch(() => json({})) });
    await expect(ytm.getLibraryPlaylists()).rejects.toThrow(/provide authentication/);
  });
});
