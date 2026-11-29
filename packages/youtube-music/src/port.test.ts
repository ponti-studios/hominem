/** `ytm port`: scoring, resolution, and the write/verify contract. */
import { strict as assert } from 'node:assert';

import { test } from 'vitest';

import type { YTMusic } from './facade.ts';
import {
  artistScore,
  durationScore,
  materializePlaylist,
  portTitle,
  resolvePlaylist,
  scoreCandidate,
  stripVersionSuffix,
  titleScore,
  versionSignature,
  type PortPlaylist,
  type PortReport,
  type PortTrack,
} from './port.ts';
import type { PlaylistDetail } from './types.ts';
import { resetClientCache, runYtm, type YtmDeps } from './ytm.ts';

/** The CLI adapter passes its audit log and Spotify read; tests keep the old call shape. */
const main = (argv: string[], deps: Partial<YtmDeps>): Promise<number> =>
  runYtm(argv, { log: deps.log!, fetchSpotifyPlaylist: deps.fetchSpotifyPlaylist! }, deps);

const spotifyTrack = (overrides: Partial<PortTrack> = {}): PortTrack => ({
  title: 'Song',
  artists: 'Artist',
  album: 'Album',
  uri: 'spotify:track:1',
  id: '1',
  duration_ms: 200_000,
  ...overrides,
});

const candidate = (overrides: Record<string, unknown> = {}) => ({
  title: 'Song',
  artists: 'Artist',
  videoId: 'v1',
  duration: '3:20',
  ...overrides,
});

const fakeYtm = (overrides: Record<string, unknown> = {}): YTMusic =>
  ({
    search: async () => [candidate()],
    getLibraryPlaylists: async () => [],
    createPlaylist: async () => 'PLNEW',
    addPlaylistItems: async () => ({ status: 'STATUS_SUCCEEDED' }),
    getPlaylist: async (): Promise<PlaylistDetail> => ({
      title: 'x',
      count: 1,
      tracks: [
        {
          title: 'Song',
          artists: 'Artist',
          videoId: 'v1',
          setVideoId: null,
          duration: '3:20',
          album: null,
          likeStatus: null,
        },
      ],
    }),
    ...overrides,
  }) as unknown as YTMusic;

const playlistOf = (tracks: PortTrack[], name = 'crate.test'): PortPlaylist => ({
  id: 'PLSPOT',
  name,
  tracks,
});

// ---- scoring ---------------------------------------------------------------------------------

test('port scoring: exact title/artist/duration is a confident match', () => {
  assert.equal(titleScore('Song', 'Song'), 1);
  assert.equal(artistScore('Artist', 'Artist'), 1);
  assert.equal(durationScore(200_000, '3:20'), 1);
});

test('port scoring: a remix never passes as the original', () => {
  const score = titleScore('Song', 'Song (Slow Hands Remix)');
  assert.ok(score <= 0.55, `expected version-penalized title score, got ${score}`);
  assert.notDeepEqual(versionSignature('Song'), versionSignature('Song (Slow Hands Remix)'));
});

test('port scoring: "original mix" is the base version, but an extended mix is not', () => {
  assert.deepEqual(
    versionSignature('All the Same - Original Mix'),
    versionSignature('All the Same'),
  );
  assert.notDeepEqual(
    versionSignature('Bar A Thym'),
    versionSignature('Bar A Thym (Extended Mix)'),
  );
});

test('port scoring: a trailing version segment is stripped for the query, and nothing else', () => {
  assert.equal(stripVersionSuffix('Song - Extended Mix'), 'Song');
  assert.equal(stripVersionSuffix('Song'), 'Song');
  assert.equal(stripVersionSuffix('Song - Live - Remix'), 'Song - Live');
  // No version word, or a hyphen inside the segment: leave the title alone.
  assert.equal(stripVersionSuffix('Song - Part 2'), 'Song - Part 2');
  assert.equal(stripVersionSuffix('Song - Extended-Version'), 'Song - Extended-Version');
});

test('port scoring: a bracketed version marker is a version marker, not noise', () => {
  assert.deepEqual([...versionSignature('Song [Live]')], ['live']);
  const score = scoreCandidate(spotifyTrack({ title: 'Song', duration_ms: 200_000 }), {
    title: 'Song [Live]',
    artists: 'Artist',
    videoId: 'v1',
    duration: '3:32',
  });
  assert.ok(score.total < 0.7, `expected the live take to be rejected, got ${score.total}`);
});

test('port scoring: a wrong-length recording is rejected by the duration gate', () => {
  assert.equal(durationScore(188_000, '4:40'), 0);
});

test('port scoring: "Radio Edit" with the same length is the same recording', () => {
  const score = scoreCandidate(
    spotifyTrack({ title: 'Sandstorm', artists: 'Darude', duration_ms: 225_000 }),
    {
      title: 'Sandstorm (Radio Edit)',
      artists: 'Darude',
      videoId: 'v1',
      duration: '3:47',
    },
  );
  assert.ok(score.title > 0.8, `expected uncapped title score, got ${score.title}`);
  assert.ok(score.total >= 0.9, `expected confident total, got ${score.total}`);
});

// ---- resolution ------------------------------------------------------------------------------

test('port resolve: accepts a clean match and reports the shape', async () => {
  const report = await resolvePlaylist(fakeYtm(), playlistOf([spotifyTrack()]), { pauseMs: 0 });
  assert.equal(report.total, 1);
  assert.equal(report.matched, 1);
  assert.equal(report.unmatched, 0);
  assert.equal(report.rate, 1);
  assert.equal(report.results[0]!.match?.videoId, 'v1');
  assert.equal(report.results[0]!.accepted, true);
});

test('port resolve: an extended mix does not satisfy the original', async () => {
  const ytm = fakeYtm({
    search: async () => [candidate({ title: 'Song (Extended Mix)', duration: '6:00' })],
  });
  const report = await resolvePlaylist(ytm, playlistOf([spotifyTrack()]), { pauseMs: 0 });
  assert.equal(report.matched, 0);
  assert.equal(report.results[0]!.accepted, false);
  assert.ok(report.results[0]!.score!.title <= 0.55);
});

test('port resolve: falls through to album context for a rare track', async () => {
  const queries: string[] = [];
  const ytm = fakeYtm({
    search: async (query: string) => {
      queries.push(query);
      if (query.includes('Je Ne Sais Quoi'))
        return [
          candidate({ videoId: 'rare', title: 'Lullaby', artists: 'PillowTalk', duration: '8:10' }),
        ];
      return [
        candidate({
          videoId: 'noise',
          title: 'Lullaby (Extended Mix)',
          artists: 'Icaru5',
          duration: '5:51',
        }),
      ];
    },
  });
  const report = await resolvePlaylist(
    ytm,
    playlistOf([
      spotifyTrack({
        title: 'Lullaby',
        artists: 'PillowTalk',
        album: 'Je Ne Sais Quoi',
        duration_ms: 490_000,
      }),
    ]),
    { pauseMs: 0 },
  );
  assert.equal(report.results[0]!.match?.videoId, 'rare');
  assert.ok(queries.some((query) => query.includes('Je Ne Sais Quoi')));
});

test('port resolve: falls back to the videos filter for official-audio uploads', async () => {
  const filters: string[] = [];
  const ytm = fakeYtm({
    search: async (_query: string, options: { filter?: string }) => {
      filters.push(options.filter ?? '');
      if (options.filter === 'videos') {
        return [candidate({ videoId: 'vid', title: 'Song (Official Audio)', duration: '3:20' })];
      }
      return [
        candidate({ videoId: 'cover', title: 'Song', artists: 'Cover Band', duration: '3:20' }),
      ];
    },
  });
  const report = await resolvePlaylist(ytm, playlistOf([spotifyTrack()]), { pauseMs: 0 });
  assert.equal(report.results[0]!.match?.videoId, 'vid');
  assert.ok(filters.includes('videos'));
});

test('port resolve: a lower-ranked candidate that clears every gate wins the match', async () => {
  const ytm = fakeYtm({
    search: async () => [
      candidate({ videoId: 'too-long', duration: '4:00' }),
      candidate({
        videoId: 'fits',
        title: 'Song (Official Audio)',
        artists: 'Other Artist',
        duration: '3:31',
      }),
    ],
  });
  const report = await resolvePlaylist(ytm, playlistOf([spotifyTrack()]), { pauseMs: 0 });
  const [result] = report.results;
  assert.equal(result!.accepted, true);
  assert.equal(result!.match?.videoId, 'fits');
  // The rejected top total is still reported, so the guess is visible.
  assert.equal(result!.best?.videoId, 'too-long');
});

test('port resolve: duplicate videos are reported once', async () => {
  const report = await resolvePlaylist(
    fakeYtm(),
    playlistOf([spotifyTrack({ uri: 'a', id: 'a' }), spotifyTrack({ uri: 'b', id: 'b' })]),
    { pauseMs: 0 },
  );
  assert.deepEqual(report.duplicateVideos, ['v1']);
});

// ---- write + verify --------------------------------------------------------------------------

test('port title: strips invalid title characters and appends .port', () => {
  assert.equal(portTitle('crate.wolflamb'), 'crate.wolflamb.port');
  assert.equal(portTitle('a <b>'), 'a b.port');
});

test('port write: refuses an existing .port playlist and writes nothing', async () => {
  let created = 0;
  const ytm = fakeYtm({
    getLibraryPlaylists: async () => [{ title: 'crate.test.port', playlistId: 'OLD', count: 1 }],
    createPlaylist: async () => {
      created += 1;
      return 'PLNEW';
    },
  });
  const report = makeReport(1);
  await assert.rejects(
    materializePlaylist(ytm, report, 'crate.test.port', { pauseMs: 0 }),
    /already exists/,
  );
  assert.equal(created, 0);
});

test('port write: chunks adds at 100 and verifies the readback order', async () => {
  const batches: string[][] = [];
  const videoIds = Array.from({ length: 150 }, (_, index) => `v${index}`);
  const ytm = fakeYtm({
    addPlaylistItems: async (_id: string, ids: string[]) => {
      batches.push(ids);
      return { status: 'STATUS_SUCCEEDED' };
    },
    getPlaylist: async (): Promise<PlaylistDetail> => ({
      title: 'x',
      count: videoIds.length,
      tracks: videoIds.map((videoId) => ({
        title: 't',
        artists: 'a',
        videoId,
        setVideoId: null,
        duration: null,
        album: null,
        likeStatus: null,
      })),
    }),
  });
  const receipt = await materializePlaylist(ytm, makeReport(150), 'crate.test.port', {
    pauseMs: 0,
  });
  assert.equal(batches.length, 2);
  assert.equal(batches[0]!.length, 100);
  assert.equal(batches[1]!.length, 50);
  assert.equal(receipt.orderVerified, true);
  assert.equal(receipt.count, 150);
});

test('port write: a readback mismatch fails loudly and leaves the playlist', async () => {
  const ytm = fakeYtm({
    getPlaylist: async (): Promise<PlaylistDetail> => ({
      title: 'x',
      count: 0,
      tracks: [],
    }),
  });
  await assert.rejects(
    materializePlaylist(ytm, makeReport(1), 'crate.test.port', { pauseMs: 0 }),
    /did not match/,
  );
});

test('port write: waits out a transient readback and then verifies', async () => {
  let reads = 0;
  const report = makeReport(2);
  const ytm = fakeYtm({
    getPlaylist: async (): Promise<PlaylistDetail> => {
      reads += 1;
      if (reads <= 2) throw new Error('contents missing');
      return {
        title: 'x',
        count: 2,
        tracks: ['v0', 'v1'].map((videoId) => ({
          title: 't',
          artists: 'a',
          videoId,
          setVideoId: null,
          duration: null,
          album: null,
          likeStatus: null,
        })),
      };
    },
  });
  const receipt = await materializePlaylist(ytm, report, 'crate.test.port', { pauseMs: 0 });
  assert.equal(receipt.orderVerified, true);
  assert.equal(reads, 3);
});

test('port write: refuses to create an empty playlist', async () => {
  const ytm = fakeYtm();
  await assert.rejects(
    materializePlaylist(ytm, makeReport(0), 'crate.test.port'),
    /nothing matched/,
  );
});

const makeReport = (count: number): PortReport => ({
  playlist: 'crate.test',
  spotifyPlaylistId: 'PLSPOT',
  total: count,
  matched: count,
  unmatched: 0,
  rate: count ? 1 : 0,
  duplicateVideos: [],
  results: Array.from({ length: count }, (_, index) => ({
    spotify: spotifyTrack({ id: `s${index}`, uri: `spotify:track:s${index}` }),
    accepted: true,
    best: { title: 'Song', artists: 'Artist', videoId: `v${index}`, duration: '2:00' },
    match: { title: 'Song', artists: 'Artist', videoId: `v${index}`, duration: '2:00' },
    score: { title: 1, artist: 1, duration: 1, total: 1 },
    alternates: [],
  })),
});

// ---- command wiring --------------------------------------------------------------------------

const harness = (
  client: YTMusic = fakeYtm(),
  spotify: PortPlaylist = playlistOf([spotifyTrack()]),
) => {
  const logs: Record<string, unknown>[] = [];
  const stdout: string[] = [];
  const stderr: string[] = [];
  const deps: Partial<YtmDeps> = {
    authPath: '/nonexistent/auth.json',
    harvest: () => 1,
    createClient: async () => client,
    fetchSpotifyPlaylist: async () => spotify,
    log: ((_connector: string, _argv: string[], row: Record<string, unknown>) => {
      logs.push(row);
    }) as unknown as YtmDeps['log'],
    stdout: (text) => stdout.push(text),
    stderr: (text) => stderr.push(text),
    now: () => 1_700_000_000_000,
  };
  return { deps, logs, stdout, stderr };
};

test('port command: dry run writes nothing and audits the run', async () => {
  resetClientCache();
  let created = 0;
  const client = fakeYtm({
    createPlaylist: async () => {
      created += 1;
      return 'PLNEW';
    },
  });
  const h = harness(client);
  assert.equal(await main(['port', 'PLSPOT'], h.deps), 0);
  const body = JSON.parse(h.stdout[0]!);
  assert.equal(body.ok, true);
  assert.equal(body.matched, 1);
  assert.equal(body.created, undefined);
  assert.equal(created, 0);
  assert.equal(h.logs[0]!.service, 'port');
  assert.deepEqual(h.logs[0]!.params, ['PLSPOT']);
});

test('port command: an unmatched track reports its top candidate as bestGuess', async () => {
  resetClientCache();
  const client = fakeYtm({
    search: async () => [
      candidate({ videoId: 'guess', title: 'Different Song', artists: 'Nobody', duration: '1:00' }),
      candidate({ videoId: 'worse', title: 'Zzz', artists: 'Nobody', duration: '1:10' }),
    ],
  });
  const h = harness(client);
  assert.equal(await main(['port', 'PLSPOT'], h.deps), 0);
  const body = JSON.parse(h.stdout[0]!);
  assert.equal(body.matched, 0);
  assert.equal(body.tracks[0].videoId, null);
  assert.equal(body.tracks[0].bestGuess.videoId, 'guess');
  assert.equal(body.tracks[0].bestGuess.title, 'Different Song');
  assert.equal(body.tracks[0].bestGuess.total, body.tracks[0].score);
});

test('port command: --write creates, verifies, and reports the receipt', async () => {
  resetClientCache();
  const h = harness();
  assert.equal(await main(['port', 'PLSPOT', '--write'], h.deps), 0);
  const body = JSON.parse(h.stdout[0]!);
  assert.equal(body.created.playlistId, 'PLNEW');
  assert.equal(body.created.orderVerified, true);
  assert.deepEqual(h.logs[0]!.params, ['PLSPOT']);
});

test('port command: missing playlist id exits 2 with an audit row', async () => {
  resetClientCache();
  const h = harness();
  assert.equal(await main(['port'], h.deps), 2);
  assert.match(h.stdout[0]!, /spotifyPlaylistId/);
  assert.equal(h.logs[0]!.isError, true);
});
