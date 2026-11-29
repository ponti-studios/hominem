#!/usr/bin/env node
/**
 * YouTube Music connector — the whole surface, in-process.
 *
 * Calls the vendored yt-music-node client directly: no subprocess, no
 * Python, no $YTM_CLI. Auth is a headers file at
 * ~/.hominem/youtube-music-auth.json (chmod 600), harvested from this Mac's
 * Chrome profile by harvest.ts and re-harvested automatically when the
 * session ages out (see getClient/callWithRetry).
 *
 * Every dispatched invocation records ONE audit row in ~/.hominem/agent.db
 * (events, connector "youtube-music"). The one policy this module owns:
 * `delete` refuses without an explicit --yes (exit 3, named, no external
 * call, no audit row because nothing happened).
 *
 * Exit codes: 0 ok, 1 usage, 2 missing-auth/tool error, 3 delete-without---yes.
 *
 * Usage (through the launcher):
 *   hominem ytm status                      # library playlists summary
 *   hominem ytm playlists                   # list library playlists
 *   hominem ytm playlist <playlistId>       # a playlist's tracks
 *   hominem ytm search <query...>           # song search (top 10)
 *   hominem ytm create <title> [privacy]     # PRIVATE|PUBLIC|UNLISTED
 *   hominem ytm add <playlistId> <videoId...>
 *   hominem ytm add-playlist <pid> <sourcePid>
 *   hominem ytm remove <playlistId> <videoId...>
 *   hominem ytm edit <pid> [--title T] [--description D] [--privacy P]
 *   hominem ytm delete <playlistId> --yes   # irreversible; --yes required
 *   hominem ytm reauth                      # force the cookie re-harvest
 *   hominem ytm port <spotifyPlaylistId>    # dry-run report; --write to materialize
 */
import { existsSync } from 'node:fs';

import { YTMusic } from './facade.ts';
import { AUTH_PATH, harvestChromeCookies } from './harvest.ts';
import { callWithRetry, isYtmCommand, trackLine } from './ops.ts';
import { materializePlaylist, portTitle, resolvePlaylist } from './port.ts';
import type { PortPlaylist } from './port.ts';
import type { PrivacyStatus } from './types.ts';

const CONNECTOR = 'youtube-music';
export const CLIENT_TTL_S = 1800;
export const USAGE = `Usage:
  ytm status | playlists | playlist <playlistId> | search <query...>
  ytm create <title> [privacy] | add <playlistId> <videoId...>
  ytm add-playlist <pid> <sourcePid> | remove <playlistId> <videoId...>
  ytm edit <pid> [--title T] [--description D] [--privacy P]
  ytm delete <playlistId> --yes | reauth
  ytm port <spotifyPlaylistId> [--write]   # dry run unless --write
`;

/** One audit row. Mirrors the CLI's logEvent options without importing the CLI. */
export interface AuditEvent {
  tsRequest: string;
  tsRequestMs: number;
  tsResponse?: string;
  tsResponseMs?: number;
  durationMs?: number;
  service?: string;
  params?: unknown;
  jsonBody?: unknown;
  response?: unknown;
  httpStatus?: number;
  ok?: boolean;
  isError?: boolean;
  error?: unknown;
  exitCode?: number;
  stderr?: string;
  path?: string;
}

export type AuditLogger = (connector: string, argv: string[], row: AuditEvent) => unknown;

export interface YtmDeps {
  authPath: string;
  harvest: () => number;
  createClient: () => Promise<YTMusic>;
  fetchSpotifyPlaylist: (playlistId: string) => Promise<PortPlaylist>;
  log: AuditLogger;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  now: () => number;
}

/** What the host must provide; everything else has defaults inside the package. */
export type YtmHost = Pick<YtmDeps, 'log' | 'fetchSpotifyPlaylist'>;

type YtmOverrides = Partial<Omit<YtmDeps, 'log' | 'fetchSpotifyPlaylist'>>;

const defaultDeps = (): Omit<YtmDeps, 'log' | 'fetchSpotifyPlaylist'> => ({
  authPath: AUTH_PATH,
  harvest: () => harvestChromeCookies(),
  createClient: () => YTMusic.fromAuthFile(AUTH_PATH),
  stdout: (t) => process.stdout.write(t),
  stderr: (t) => process.stderr.write(t),
  now: () => Date.now(),
});

let cached: YTMusic | null = null;
let builtAtMs = 0;

/** Python get_client(): 1800s TTL; harvest only when forced, unbuilt, or auth file missing. */
export const getClient = async (force: boolean, deps: YtmDeps): Promise<YTMusic> => {
  const stale = deps.now() - builtAtMs > CLIENT_TTL_S * 1000;
  if (force || cached === null || stale || !existsSync(deps.authPath)) {
    if (force || cached === null || !existsSync(deps.authPath)) deps.harvest();
    cached = await deps.createClient();
    builtAtMs = deps.now();
  }
  return cached;
};

export const resetClientCache = (): void => {
  cached = null;
  builtAtMs = 0;
};

const asPrivacy = (value: string | undefined): PrivacyStatus =>
  value === 'PUBLIC' || value === 'UNLISTED' ? value : 'PRIVATE';

async function dispatch(argv: string[], deps: YtmDeps): Promise<unknown> {
  const cmd = argv[0] as string;
  const call = <T>(fn: (yt: YTMusic) => Promise<T>): Promise<T> =>
    callWithRetry(fn, (force) => getClient(force ?? false, deps));
  switch (cmd) {
    case 'status': {
      const pls = (await call((yt) => yt.getLibraryPlaylists(100))) ?? [];
      return {
        ok: true,
        library_playlists: pls.length,
        playlists: pls.map((p) => ({ title: p.title, playlistId: p.playlistId, count: p.count })),
      };
    }
    case 'playlists': {
      const pls = (await call((yt) => yt.getLibraryPlaylists(100))) ?? [];
      return pls.map((p) => ({ title: p.title, playlistId: p.playlistId, count: p.count }));
    }
    case 'playlist': {
      const pl = await call((yt) => yt.getPlaylist(argv[1] as string, { limit: null }));
      return { title: pl.title, count: pl.tracks.length, tracks: pl.tracks.map(trackLine) };
    }
    case 'search': {
      const res =
        (await call((yt) => yt.search(argv.slice(1).join(' '), { filter: 'songs', limit: 10 }))) ??
        [];
      return res.map(trackLine);
    }
    case 'create': {
      const pid = await call((yt) =>
        yt.createPlaylist(argv[1] as string, '', { privacyStatus: asPrivacy(argv[2]) }),
      );
      return { ok: true, playlistId: pid };
    }
    case 'add': {
      const r = await call((yt) => yt.addPlaylistItems(argv[1] as string, argv.slice(2)));
      return { ok: true, result: r };
    }
    case 'add-playlist': {
      const r = await call((yt) =>
        yt.editPlaylist(argv[1] as string, { addPlaylistId: argv[2] as string }),
      );
      return { ok: true, result: r };
    }
    case 'remove': {
      const pid = argv[1] as string;
      const vids = new Set(argv.slice(2));
      return call(async (yt) => {
        const pl = await yt.getPlaylist(pid, { limit: null });
        const items = pl.tracks.filter((t) => t.videoId !== null && vids.has(t.videoId));
        if (!items.length) return { ok: true, removed: 0, result: 'no matching tracks' };
        const refs = items.flatMap((t) =>
          t.videoId !== null && t.setVideoId !== null
            ? [{ videoId: t.videoId, setVideoId: t.setVideoId }]
            : [],
        );
        if (!refs.length)
          return { ok: true, removed: 0, result: 'no removable tracks (missing setVideoId)' };
        const r = await yt.removePlaylistItems(pid, refs);
        return { ok: true, removed: refs.length, result: r };
      });
    }
    case 'edit': {
      const opts: { title?: string; description?: string; privacyStatus?: PrivacyStatus } = {};
      const rest = argv.slice(2);
      for (let i = 0; i < rest.length - 1; i += 2) {
        if (rest[i] === '--title') opts.title = rest[i + 1];
        else if (rest[i] === '--description') opts.description = rest[i + 1];
        else if (rest[i] === '--privacy') opts.privacyStatus = asPrivacy(rest[i + 1]);
      }
      const r = await call((yt) => yt.editPlaylist(argv[1] as string, opts));
      return { ok: true, result: r };
    }
    case 'delete': {
      const r = await call((yt) => yt.deletePlaylist(argv[1] as string));
      return { ok: true, result: String(r).slice(0, 200) };
    }
    case 'port': {
      const spotifyPlaylistId = argv[1];
      if (!spotifyPlaylistId) throw new Error('ytm port: missing spotifyPlaylistId');
      const write = argv.includes('--write');
      const playlist = await deps.fetchSpotifyPlaylist(spotifyPlaylistId);
      const onProgress = process.stderr.isTTY
        ? (done: number, total: number, title: string) =>
            deps.stderr(`\r${done}/${total}  ${title}`.slice(0, 90).padEnd(90))
        : undefined;
      const report = await call((yt) => resolvePlaylist(yt, playlist, { onProgress }));
      if (process.stderr.isTTY && playlist.tracks.length) deps.stderr('\n');
      const tracks = report.results.map((result) => {
        const score = result.score ? Number(result.score.total.toFixed(3)) : null;
        return {
          title: result.spotify.title,
          artists: result.spotify.artists,
          videoId: result.match?.videoId ?? null,
          ytmTitle: result.match?.title ?? null,
          ytmArtists: result.match?.artists ?? null,
          score,
          accepted: result.accepted,
          ...(result.accepted || !result.best
            ? {}
            : {
                bestGuess: {
                  title: result.best.title,
                  artists: result.best.artists,
                  videoId: result.best.videoId,
                  total: score,
                },
              }),
        };
      });
      const summary = {
        ok: true,
        playlist: report.playlist,
        spotifyPlaylistId: report.spotifyPlaylistId,
        total: report.total,
        matched: report.matched,
        unmatched: report.unmatched,
        rate: report.rate,
        duplicateVideos: report.duplicateVideos,
        tracks,
      };
      if (!write) return summary;
      // No retry wrapper here: retrying a half-finished materialize could create a
      // second playlist. A failed write is left for inspection and is safe to rerun.
      const created = await materializePlaylist(
        await getClient(false, deps),
        report,
        portTitle(report.playlist),
      );
      return { ...summary, created };
    }
    default:
      throw new Error(`unknown command: ${cmd}`);
  }
}

export async function runYtm(
  argv = process.argv.slice(2),
  host: YtmHost,
  overrides: YtmOverrides = {},
): Promise<number> {
  const deps: YtmDeps = {
    ...defaultDeps(),
    ...overrides,
    log: host.log,
    fetchSpotifyPlaylist: host.fetchSpotifyPlaylist,
  };
  if (argv[0] === 'delete' && !argv.includes('--yes')) {
    deps.stderr(
      'ytm delete is irreversible. Re-run with --yes to confirm:\n  ytm delete <playlistId> --yes\n',
    );
    return 3;
  }
  if (!isYtmCommand(argv[0])) {
    deps.stdout(USAGE);
    return 1;
  }
  const cmd = argv[0];
  const cleanArgs = argv.slice(1).filter((a) => a !== '--yes' && a !== '--write');
  const tsReqMs = deps.now();
  const start = performance.now();
  let body: unknown;
  let exitCode = 0;
  let stderrText = '';
  try {
    body =
      cmd === 'reauth'
        ? { ok: true, harvested_cookies: deps.harvest() }
        : await dispatch(argv, deps);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    body = { ok: false, error: message.slice(0, 500) };
    stderrText = message.slice(0, 500);
    exitCode = 2;
  }
  const durationMs = Math.round(performance.now() - start);
  const tsResMs = deps.now();
  const isError = exitCode !== 0;
  deps.log(CONNECTOR, argv, {
    tsRequest: new Date(tsReqMs).toISOString(),
    tsRequestMs: tsReqMs,
    tsResponse: new Date(tsResMs).toISOString(),
    tsResponseMs: tsResMs,
    durationMs,
    service: cmd,
    params: cleanArgs,
    response: body,
    httpStatus: isError ? undefined : 200,
    ok: !isError,
    isError,
    error: isError ? { error: 'tool_error', message: stderrText, requestId: null } : undefined,
    exitCode,
    stderr: stderrText || undefined,
  });
  deps.stdout(`${JSON.stringify(body)}\n`);
  if (stderrText) deps.stderr(`${stderrText}\n`);
  return exitCode;
}
