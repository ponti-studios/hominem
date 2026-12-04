/** youtube-music connector: in-process operations + the audit contract. */
import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeEach, test } from 'vitest';

import { YTMusic } from './facade.ts';
import type { PlaylistDetail, PrivacyStatus } from './types.ts';
import { CLIENT_TTL_S, getClient, resetClientCache, runYtm, USAGE, type YtmDeps } from './ytm.ts';

/** The CLI adapter passes its audit log and Spotify read; tests keep the old call shape. */
const main = (argv: string[], deps: Partial<YtmDeps>): Promise<number> =>
  runYtm(argv, { log: deps.log!, fetchSpotifyPlaylist: deps.fetchSpotifyPlaylist! }, deps);

interface LogRow {
  service?: string;
  params?: unknown;
  response?: unknown;
  ok?: boolean;
  isError?: boolean;
  exitCode?: number;
  stderr?: string;
}

interface Harness {
  deps: Partial<YtmDeps>;
  logs: LogRow[];
  stdout: string[];
  stderr: string[];
}

const track = (videoId: string, setVideoId: string | null = 'set') => ({
  title: 'Song',
  artists: 'A',
  videoId,
  setVideoId,
  duration: '3:00',
  album: null,
  likeStatus: null,
});

const fakeClient = (overrides: Partial<Record<string, unknown>> = {}): YTMusic =>
  Object.assign(Object.create(YTMusic.prototype), {
    getLibraryPlaylists: async () => [{ title: 'drill', playlistId: 'PL1', count: 48 }],
    getPlaylist: async (): Promise<PlaylistDetail> => ({
      title: 'drill',
      count: 1,
      tracks: [track('v1')],
    }),
    search: async () => [track('v1')],
    createPlaylist: async () => 'PLnew',
    addPlaylistItems: async () => ({ status: 'STATUS_SUCCEEDED' }),
    editPlaylist: async () => 'STATUS_SUCCEEDED',
    removePlaylistItems: async () => 'STATUS_SUCCEEDED',
    deletePlaylist: async () => 'STATUS_SUCCEEDED',
    ...overrides,
  });

const harness = (client: YTMusic = fakeClient(), harvested = 7): Harness => {
  const logs: LogRow[] = [];
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    logs,
    stdout,
    stderr,
    deps: {
      authPath: '/nonexistent/auth.json',
      harvest: () => harvested,
      createClient: async () => client,
      log: (_connector, _argv, row) => logs.push(row),
      stdout: (text) => stdout.push(text),
      stderr: (text) => stderr.push(text),
      now: () => 1_700_000_000_000,
    },
  };
};

beforeEach(() => resetClientCache());

test('ytm: unknown command prints usage and audits nothing', async () => {
  const h = harness();
  assert.equal(await main(['bogus'], h.deps), 1);
  assert.equal(h.stdout.join(''), USAGE);
  assert.equal(h.logs.length, 0);
});

test('ytm: delete without --yes is refused before any client or audit', async () => {
  const h = harness();
  let created = 0;
  h.deps.createClient = async () => {
    created += 1;
    return fakeClient();
  };
  assert.equal(await main(['delete', 'PL1'], h.deps), 3);
  assert.match(h.stderr.join(''), /--yes/);
  assert.equal(created, 0);
  assert.equal(h.logs.length, 0);
});

test('ytm: status prints the summary and audits one ok row', async () => {
  const h = harness();
  assert.equal(await main(['status'], h.deps), 0);
  assert.deepEqual(JSON.parse(h.stdout[0]!), {
    ok: true,
    library_playlists: 1,
    playlists: [{ title: 'drill', playlistId: 'PL1', count: 48 }],
  });
  const row = h.logs[0]!;
  assert.equal(row.service, 'status');
  assert.deepEqual(row.params, []);
  assert.equal(row.ok, true);
  assert.equal(row.isError, false);
  assert.equal(row.exitCode, 0);
});

test('ytm: errors exit 2, print the in-band body, and audit the failure', async () => {
  const h = harness(
    fakeClient({
      getLibraryPlaylists: async () => Promise.reject(new Error('cookie harvest failed')),
    }),
  );
  assert.equal(await main(['playlists'], h.deps), 2);
  assert.deepEqual(JSON.parse(h.stdout[0]!), { ok: false, error: 'cookie harvest failed' });
  const row = h.logs[0]!;
  assert.equal(row.isError, true);
  assert.equal(row.ok, false);
  assert.equal(row.exitCode, 2);
  assert.equal(row.stderr, 'cookie harvest failed');
});

test('ytm: an auth error re-harvests once and retries', async () => {
  let calls = 0;
  const client = fakeClient({
    getLibraryPlaylists: async () => {
      calls += 1;
      if (calls === 1) throw Object.assign(new Error('Server returned HTTP 401'), { status: 401 });
      return [{ title: 'drill', playlistId: 'PL1', count: 48 }];
    },
  });
  const h = harness(client);
  let harvests = 0;
  h.deps.harvest = () => {
    harvests += 1;
    return 9;
  };
  assert.equal(await main(['status'], h.deps), 0);
  assert.equal(calls, 2);
  assert.equal(harvests, 2); // initial build + forced re-harvest
});

test('ytm: reauth forces a harvest and reports the cookie count', async () => {
  const h = harness();
  assert.equal(await main(['reauth'], h.deps), 0);
  assert.deepEqual(JSON.parse(h.stdout[0]!), { ok: true, harvested_cookies: 7 });
  assert.equal(h.logs[0]!.service, 'reauth');
});

test('ytm: delete --yes drops the guard flag from params but keeps the command', async () => {
  const h = harness(fakeClient({ deletePlaylist: async () => 'STATUS_SUCCEEDED' }));
  assert.equal(await main(['delete', 'PL1', '--yes'], h.deps), 0);
  assert.deepEqual(JSON.parse(h.stdout[0]!), { ok: true, result: 'STATUS_SUCCEEDED' });
  assert.deepEqual(h.logs[0]!.params, ['PL1']);
});

test('ytm: create maps the privacy flag and returns the new id', async () => {
  let privacy: PrivacyStatus | undefined;
  const h = harness(
    fakeClient({
      createPlaylist: async (
        _title: string,
        _description: string,
        options?: { privacyStatus?: PrivacyStatus },
      ) => {
        privacy = options?.privacyStatus;
        return 'PLnew';
      },
    }),
  );
  assert.equal(await main(['create', 'electro.techno.arson', 'PUBLIC'], h.deps), 0);
  assert.equal(privacy, 'PUBLIC');
  assert.deepEqual(JSON.parse(h.stdout[0]!), { ok: true, playlistId: 'PLnew' });
});

test('ytm: remove reports "no matching tracks" without a write', async () => {
  let removed = 0;
  const h = harness(
    fakeClient({
      getPlaylist: async () => ({ title: 'x', count: 1, tracks: [track('v1')] }),
      removePlaylistItems: async () => {
        removed += 1;
        return 'STATUS_SUCCEEDED';
      },
    }),
  );
  assert.equal(await main(['remove', 'PL1', 'other'], h.deps), 0);
  assert.deepEqual(JSON.parse(h.stdout[0]!), {
    ok: true,
    removed: 0,
    result: 'no matching tracks',
  });
  assert.equal(removed, 0);
});

test('ytm: remove sends setVideoId refs and reports the removed count', async () => {
  let sent: unknown;
  const h = harness(
    fakeClient({
      getPlaylist: async () => ({
        title: 'x',
        count: 2,
        tracks: [track('v1', 's1'), track('v2', 's2')],
      }),
      removePlaylistItems: async (_id: string, refs: unknown) => {
        sent = refs;
        return 'STATUS_SUCCEEDED';
      },
    }),
  );
  assert.equal(await main(['remove', 'PL1', 'v1'], h.deps), 0);
  assert.deepEqual(JSON.parse(h.stdout[0]!), { ok: true, removed: 1, result: 'STATUS_SUCCEEDED' });
  assert.deepEqual(sent, [{ videoId: 'v1', setVideoId: 's1' }]);
});

test('ytm: playlist output keeps the track line shape', async () => {
  const h = harness();
  assert.equal(await main(['playlist', 'PL1'], h.deps), 0);
  assert.deepEqual(JSON.parse(h.stdout[0]!), {
    title: 'drill',
    count: 1,
    tracks: [{ title: 'Song', artists: 'A', videoId: 'v1', setVideoId: 'set', duration: '3:00' }],
  });
});

test('ytm: getClient harvests when the auth file is missing and caches after', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ytm-client-'));
  const authPath = join(dir, 'auth.json');
  let harvests = 0;
  let created = 0;
  const deps: YtmDeps = {
    log: () => undefined,
    fetchSpotifyPlaylist: () => Promise.reject(new Error('not used')),
    stdout: () => undefined,
    stderr: () => undefined,
    now: () => Date.now(),
    harvest: () => {
      harvests += 1;
      writeFileSync(authPath, '{}', { mode: 0o600 });
      return 1;
    },
    createClient: async () => {
      created += 1;
      return fakeClient();
    },
    authPath,
  };
  try {
    await getClient(false, deps);
    await getClient(false, deps);
    assert.equal(harvests, 1);
    assert.equal(created, 1);
    assert.equal(CLIENT_TTL_S, 1800);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
