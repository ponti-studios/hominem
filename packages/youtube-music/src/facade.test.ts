import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { YTMusic } from './facade.ts';
import { YTMusic as VendorClient } from './vendor/client.ts';

/** A vendored-client stub: the facade only maps its results and forwards arguments. */
const stubClient = (overrides: Record<string, unknown> = {}): VendorClient => {
  const calls = {
    getLibraryPlaylists: vi.fn(async () => []),
    getPlaylist: vi.fn(async () => ({ title: '', tracks: [] })),
    search: vi.fn(async () => []),
    createPlaylist: vi.fn(async () => 'PLnew'),
    addPlaylistItems: vi.fn(async () => ({ status: 'STATUS_SUCCEEDED' })),
    editPlaylist: vi.fn(async () => 'STATUS_SUCCEEDED'),
    removePlaylistItems: vi.fn(async () => 'STATUS_SUCCEEDED'),
    deletePlaylist: vi.fn(async () => 'STATUS_SUCCEEDED'),
    ...overrides,
  };
  const client: VendorClient = Object.assign(Object.create(VendorClient.prototype), calls);
  recorded.set(client, calls);
  return client;
};

const recorded = new WeakMap<VendorClient, Record<string, ReturnType<typeof vi.fn>>>();

const callsOf = (client: VendorClient): Record<string, ReturnType<typeof vi.fn>> =>
  recorded.get(client) ?? {};

const facadeWith = (
  overrides: Record<string, unknown> = {},
): { ytm: YTMusic; client: VendorClient } => {
  const client = stubClient(overrides);
  return { ytm: new YTMusic(client), client };
};

describe('facade result shaping', () => {
  it('maps library playlists and turns the count string into a number', async () => {
    const { ytm } = facadeWith({
      getLibraryPlaylists: vi.fn(async () => [
        { title: 'drill', playlistId: 'PL1', count: '48' },
        { title: 'no count', playlistId: 'PL2', thumbnails: null },
      ]),
    });
    expect(await ytm.getLibraryPlaylists(100)).toEqual([
      { title: 'drill', playlistId: 'PL1', count: 48 },
      { title: 'no count', playlistId: 'PL2', count: null },
    ]);
  });

  it('joins artist names and keeps setVideoId for editable playlists', async () => {
    const { ytm } = facadeWith({
      getPlaylist: vi.fn(async () => ({
        title: 'drill',
        tracks: [
          {
            title: 'Song',
            artists: [
              { name: 'A', id: null },
              { name: 'B', id: null },
            ],
            videoId: 'vid1',
            setVideoId: 'set1',
            duration: '3:12',
            album: { name: 'Album', id: null },
            likeStatus: 'LIKE',
          },
        ],
      })),
    });
    expect(await ytm.getPlaylist('PL1', { limit: null })).toEqual({
      title: 'drill',
      count: 1,
      tracks: [
        {
          title: 'Song',
          artists: 'A, B',
          videoId: 'vid1',
          setVideoId: 'set1',
          duration: '3:12',
          album: 'Album',
          likeStatus: 'LIKE',
        },
      ],
    });
  });

  it('drops search results without a videoId and keeps the song shape', async () => {
    const { ytm, client } = facadeWith({
      search: vi.fn(async () => [
        {
          title: 'Keep',
          artists: [{ name: 'A', id: null }],
          videoId: 'vid1',
          duration: '2:00',
          album: null,
        },
        { title: 'Drop', artists: [], duration: null },
      ]),
    });
    const results = await ytm.search('query', { filter: 'songs', limit: 10 });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      title: 'Keep',
      artists: 'A',
      videoId: 'vid1',
      resultType: 'song',
    });
    expect(callsOf(client)['search']).toHaveBeenCalledWith('query', {
      filter: 'songs',
      limit: 10,
      signal: undefined,
    });
  });

  it('never returns more results than the requested limit', async () => {
    const { ytm } = facadeWith({
      search: vi.fn(async () =>
        Array.from({ length: 20 }, (_, index) => ({
          title: `Song ${index}`,
          artists: [{ name: 'A', id: null }],
          videoId: `vid${index}`,
        })),
      ),
    });
    expect(await ytm.search('query', { filter: 'songs', limit: 10 })).toHaveLength(10);
  });

  it('passes the videos filter through', async () => {
    const { ytm, client } = facadeWith();
    await ytm.search('q', { filter: 'videos', limit: 3 });
    expect(callsOf(client)['search']).toHaveBeenCalledWith('q', {
      filter: 'videos',
      limit: 3,
      signal: undefined,
    });
  });

  it('rejects an unsupported search filter before any request', async () => {
    const { ytm, client } = facadeWith();
    await expect(ytm.search('q', JSON.parse('{"filter":"albums"}'))).rejects.toThrow(
      /unsupported search filter/,
    );
    expect(callsOf(client)['search']).not.toHaveBeenCalled();
  });
});

describe('facade write operations', () => {
  it('creates a playlist with PRIVATE default and returns the id', async () => {
    const { ytm, client } = facadeWith();
    expect(await ytm.createPlaylist('title')).toBe('PLnew');
    expect(callsOf(client)['createPlaylist']).toHaveBeenCalledWith('title', '', {
      privacyStatus: 'PRIVATE',
      signal: undefined,
    });
  });

  it('fails when createPlaylist returns no playlistId', async () => {
    const { ytm } = facadeWith({
      createPlaylist: vi.fn(async () => ({ status: 'STATUS_FAILED' })),
    });
    await expect(ytm.createPlaylist('title')).rejects.toThrow(/missing playlistId/);
  });

  it('adds videos through the vendored addPlaylistItems', async () => {
    const { ytm, client } = facadeWith();
    await ytm.addPlaylistItems('PL1', ['a', 'b'], { duplicates: true });
    expect(callsOf(client)['addPlaylistItems']).toHaveBeenCalledWith('PL1', {
      videoIds: ['a', 'b'],
      duplicates: true,
      signal: undefined,
    });
  });

  it('requires at least one edit', async () => {
    const { ytm } = facadeWith();
    await expect(ytm.editPlaylist('PL1', {})).rejects.toThrow(/at least one change/);
  });

  it('removes tracks and short-circuits an empty list', async () => {
    const { ytm, client } = facadeWith();
    expect(await ytm.removePlaylistItems('PL1', [])).toEqual({ removed: 0 });
    expect(callsOf(client)['removePlaylistItems']).not.toHaveBeenCalled();
    await ytm.removePlaylistItems('PL1', [{ videoId: 'v', setVideoId: 's' }]);
    expect(callsOf(client)['removePlaylistItems']).toHaveBeenCalledWith(
      'PL1',
      [{ videoId: 'v', setVideoId: 's' }],
      { signal: undefined },
    );
  });

  it('deletes through the vendored deletePlaylist', async () => {
    const { ytm, client } = facadeWith();
    expect(await ytm.deletePlaylist('PL1')).toBe('STATUS_SUCCEEDED');
    expect(callsOf(client)['deletePlaylist']).toHaveBeenCalledWith('PL1', { signal: undefined });
  });
});

describe('auth file rules', () => {
  let dir: string | undefined;

  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  const authFile = (mode: number): string => {
    dir = mkdtempSync(join(tmpdir(), 'ytm-auth-'));
    const path = join(dir, 'auth.json');
    writeFileSync(
      path,
      JSON.stringify({ cookie: '__Secure-3PAPISID=sap', origin: 'https://music.youtube.com' }),
    );
    chmodSync(path, mode);
    return path;
  };

  it('refuses a headers file with broader permissions', async () => {
    await expect(YTMusic.fromAuthFile(authFile(0o644))).rejects.toThrow(/chmod 600/);
  });

  it('accepts a chmod-600 headers file', async () => {
    const ytm = await YTMusic.fromAuthFile(authFile(0o600));
    expect(ytm).toBeInstanceOf(YTMusic);
  });

  it('never quotes a malformed auth file in the error', async () => {
    dir = mkdtempSync(join(tmpdir(), 'ytm-auth-'));
    const path = join(dir, 'auth.json');
    writeFileSync(path, '{"cookie": "__Secure-3PAPISID=secret", bad}');
    chmodSync(path, 0o600);
    await expect(YTMusic.fromAuthFile(path)).rejects.toThrow(/auth file is not valid JSON/);
    await expect(YTMusic.fromAuthFile(path)).rejects.not.toThrow(/secret/);
  });
});
