/**
 * `hominem ytm port` — map a Spotify playlist onto YouTube Music.
 *
 * Dry run by default: resolve every Spotify track to the best YTM search
 * candidate, score it, and report what would be written. `--write` then
 * creates a private `<name>.port` playlist, adds the accepted tracks in
 * order, and verifies the readback before reporting success.
 *
 * The failure this guards against is not "no result" — it is a confident
 * match to the wrong recording (an extended mix for the original, a remix
 * for the base track). Version-word signatures plus a duration gate catch
 * that; anything uncertain is reported, never written silently.
 */
import type { YTMusic } from './facade.ts';

export interface PortTrack {
  title: string | null;
  artists: string;
  album: string | null;
  uri: string | null;
  id: string | null;
  duration_ms: number | null;
}

export interface PortPlaylist {
  id: string;
  name: string | null;
  tracks: PortTrack[];
}

export interface PortScore {
  title: number;
  artist: number;
  duration: number;
  total: number;
}

export interface PortMatch {
  title: string | null;
  artists: string;
  videoId: string;
  duration: string | null;
}

export interface PortTrackResult {
  spotify: PortTrack;
  accepted: boolean;
  /** The best candidate, shown even when rejected so the reason is visible. */
  best: PortMatch | null;
  match: PortMatch | null;
  score: PortScore | null;
  alternates: { title: string | null; artists: string; videoId: string; total: number }[];
}

export interface PortReport {
  playlist: string;
  spotifyPlaylistId: string;
  total: number;
  matched: number;
  unmatched: number;
  rate: number;
  duplicateVideos: string[];
  results: PortTrackResult[];
}

export interface PortReceipt {
  playlistId: string;
  title: string;
  count: number;
  orderVerified: boolean;
  duplicatesSkipped: number;
}

interface Candidate {
  title: string | null;
  artists: string;
  videoId: string | null;
  duration: string | null;
}

/** Confidence floor: total, title, artist, and duration must all clear their bar. */
const MIN_TOTAL = 0.7;
const MIN_TITLE = 0.75;
const MIN_ARTIST = 0.5;
const MIN_DURATION = 0.3;
/** A match this good stops further query variants for the track. */
const EARLY_EXIT = 0.9;
const QUERY_PAUSE_MS = 250;
const ADD_CHUNK = 100;
const MAX_TITLE = 150;
/** A freshly written playlist is not always readable immediately; verify with backoff. */
const READBACK_ATTEMPTS = 5;
const READBACK_PAUSE_MS = 500;

const normalize = (value: string): string =>
  value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\((?:feat|ft|with)\.[^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(
      /\s-\s(?:remaster(?:ed)?|album version|single version|explicit|clean)(?:\s\d{4})?$/g,
      ' ',
    )
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const stem = (token: string): string =>
  token.length > 3 && token.endsWith('s') && !token.endsWith('ss') ? token.slice(0, -1) : token;

/** Tokens for comparison: singularized, without one-letter noise ("LFOs" / "LFO's"). */
const tokens = (value: string): Set<string> =>
  new Set(
    normalize(value)
      .split(' ')
      .filter((token) => token.length > 1 || /\d/.test(token))
      .map(stem),
  );

const jaccard = (a: Set<string>, b: Set<string>): number => {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  return shared / (a.size + b.size - shared);
};

const contains = (a: Set<string>, b: Set<string>): boolean => {
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  for (const token of small) if (!big.has(token)) return false;
  return small.size > 0;
};

/** Words that mark a distinct version; a mismatch must never be accepted silently. */
const VERSION_WORDS = new Set([
  'remix',
  'rmx',
  'extended',
  'live',
  'dub',
  'instrumental',
  'acoustic',
  'vip',
  'bootleg',
  'rework',
  'refix',
  'reprise',
  'radio',
  'club',
  'edit',
  'mix',
  'mixed',
  'continuous',
  'version',
]);

/**
 * Version tokens keep bracketed text: `normalize` drops `[...]` for title comparison, which
 * would hide `[Live]` and let a live recording pass as the original.
 */
const signatureTokens = (value: string): Set<string> =>
  new Set(
    value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(' ')
      .filter((token) => token.length > 1 || /\d/.test(token))
      .map(stem),
  );

export const versionSignature = (value: string): Set<string> => {
  const cleaned = value
    .toLowerCase()
    .replace(/\boriginal (?:mix|version)\b/g, ' ')
    .replace(/\balbum version\b/g, ' ');
  return new Set([...signatureTokens(cleaned)].filter((token) => VERSION_WORDS.has(token)));
};

const sameSet = (a: Set<string>, b: Set<string>): boolean =>
  a.size === b.size && [...a].every((item) => b.has(item));

const baseTitleScore = (spotifyTitle: string, candidateTitle: string): number => {
  const a = tokens(spotifyTitle);
  const b = tokens(candidateTitle);
  if (normalize(spotifyTitle) === normalize(candidateTitle)) return 1;
  if (contains(a, b)) return 0.85;
  const overlap = jaccard(a, b);
  return overlap >= 0.6 ? overlap * 0.9 : overlap * 0.6;
};

export const titleScore = (spotifyTitle: string, candidateTitle: string): number => {
  const score = baseTitleScore(spotifyTitle, candidateTitle);
  return sameSet(versionSignature(spotifyTitle), versionSignature(candidateTitle))
    ? score
    : Math.min(score, 0.55);
};

export const artistScore = (spotifyArtists: string, candidateArtists: string): number => {
  const a = spotifyArtists
    .split(',')
    .map((value) => normalize(value))
    .filter(Boolean);
  const b = candidateArtists
    .split(',')
    .map((value) => normalize(value))
    .filter(Boolean);
  if (!a.length || !b.length) return 0;
  if (a.some((left) => b.some((right) => left === right))) return 1;
  const overlap = jaccard(tokens(a.join(' ')), tokens(b.join(' ')));
  return overlap >= 0.5 ? 0.8 : overlap > 0 ? 0.5 * overlap : 0;
};

const toSeconds = (value: string | null): number | null => {
  if (!value) return null;
  const parts = value.split(':').map(Number);
  if (parts.some(Number.isNaN)) return null;
  return parts.reduce((total, part) => total * 60 + part, 0);
};

export const durationScore = (
  spotifyMs: number | null,
  candidateDuration: string | null,
): number => {
  const candidateSeconds = toSeconds(candidateDuration);
  if (!spotifyMs || candidateSeconds === null) return 0.5;
  const delta = Math.abs(spotifyMs / 1000 - candidateSeconds);
  if (delta <= 2) return 1;
  if (delta <= 5) return 0.85;
  if (delta <= 10) return 0.6;
  if (delta <= 20) return 0.3;
  return 0;
};

/** YTM video titles often carry the channel/artist as a prefix: "Vernex - SIOUX". */
const withoutArtistPrefix = (title: string, artists: string): string => {
  for (const artist of artists
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)) {
    const prefix = `${artist} - `;
    if (title.toLowerCase().startsWith(prefix.toLowerCase()))
      return title.slice(prefix.length).trim();
  }
  return title;
};

export const scoreCandidate = (track: PortTrack, candidate: Candidate): PortScore => {
  const candidateTitle = withoutArtistPrefix(candidate.title ?? '', candidate.artists);
  const duration = durationScore(track.duration_ms, candidate.duration);
  const sameVersion = sameSet(
    versionSignature(track.title ?? ''),
    versionSignature(candidateTitle),
  );
  // A version-word mismatch is only fatal when the lengths also disagree: "Radio Edit"
  // and "Official Audio" at the same length are the same recording; an extended mix is not.
  const baseTitle = baseTitleScore(track.title ?? '', candidateTitle);
  const title = sameVersion || duration >= 0.85 ? baseTitle : Math.min(baseTitle, 0.55);
  const artist = artistScore(track.artists, candidate.artists);
  return { title, artist, duration, total: 0.55 * title + 0.25 * artist + 0.2 * duration };
};

const accepted = (score: PortScore): boolean =>
  score.total >= MIN_TOTAL &&
  score.title >= MIN_TITLE &&
  score.artist >= MIN_ARTIST &&
  score.duration >= MIN_DURATION;

const firstArtist = (track: PortTrack): string => track.artists.split(',')[0]?.trim() ?? '';

const toMatch = (candidate: Candidate): PortMatch => ({
  title: candidate.title,
  artists: candidate.artists,
  videoId: candidate.videoId!,
  duration: candidate.duration,
});

const VERSION_WORD = /\b(?:remix|mix|version|edit|dub|live)\b/i;

/** Drops a trailing ` - <version word>` segment. Linear scan: no regex backtracking. */
export const stripVersionSuffix = (title: string): string => {
  const marker = title.lastIndexOf(' - ');
  if (marker === -1) return title;
  const suffix = title.slice(marker + 3);
  if (suffix.includes('-') || !VERSION_WORD.test(suffix)) return title;
  return title.slice(0, marker);
};

/** Query shapes, most specific first; album context is the last resort for rare tracks. */
const queryVariants = (track: PortTrack): string[] => {
  const base = stripVersionSuffix(track.title ?? '').trim();
  const album = track.album && !/^(single|ep)$/i.test(track.album) ? track.album : null;
  return [
    `${track.title} ${firstArtist(track)}`.trim(),
    (track.title ?? '').trim(),
    `${track.title} ${track.artists}`.trim(),
    album ? `${track.title} ${firstArtist(track)} ${album}`.trim() : null,
    base && base !== track.title ? `${base} ${firstArtist(track)}`.trim() : null,
  ].filter((query): query is string => Boolean(query));
};

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export interface ResolveOptions {
  pauseMs?: number;
  onProgress?: (done: number, total: number, title: string) => void;
}

/** Resolves every track, best-first, stopping each track's search at a confident match. */
export async function resolvePlaylist(
  ytm: YTMusic,
  playlist: PortPlaylist,
  options: ResolveOptions = {},
): Promise<PortReport> {
  const pauseMs = options.pauseMs ?? QUERY_PAUSE_MS;
  const results: PortTrackResult[] = [];

  for (const [index, track] of playlist.tracks.entries()) {
    options.onProgress?.(index + 1, playlist.tracks.length, track.title ?? '');
    const candidates = new Map<string, Candidate>();
    let ranked: { candidate: Candidate; score: PortScore }[] = [];

    // Songs first; canonical recordings that only exist as official-audio videos
    // (common when a label keeps the album off the songs shelf) come from `videos`.
    search: for (const query of queryVariants(track)) {
      for (const filter of ['songs', 'videos'] as const) {
        const found = (await ytm.search(query, { filter, limit: 10 })) as Candidate[];
        for (const candidate of found) {
          if (candidate.videoId && !candidates.has(candidate.videoId))
            candidates.set(candidate.videoId, candidate);
        }
        ranked = [...candidates.values()]
          .map((candidate) => ({ candidate, score: scoreCandidate(track, candidate) }))
          .sort((left, right) => right.score.total - left.score.total);
        if ((ranked[0]?.score.total ?? 0) >= EARLY_EXIT) break search;
        if (pauseMs) await pause(pauseMs);
      }
    }

    // The top total can fail a gate the next one clears (a too-long exact title, an
    // official-audio upload at the right length), so choose the match independently.
    const best = ranked[0];
    const match = ranked.find((entry) => accepted(entry.score));
    results.push({
      spotify: track,
      accepted: Boolean(match),
      best: best ? toMatch(best.candidate) : null,
      match: match ? toMatch(match.candidate) : null,
      score: (match ?? best)?.score ?? null,
      alternates: ranked
        .filter((entry) => entry !== best && entry !== match)
        .slice(0, 2)
        .map((entry) => ({
          title: entry.candidate.title,
          artists: entry.candidate.artists,
          videoId: entry.candidate.videoId!,
          total: Number(entry.score.total.toFixed(3)),
        })),
    });
  }

  const acceptedResults = results.filter((result) => result.accepted);
  const videoIds = acceptedResults.map((result) => result.match!.videoId);
  const duplicateVideos = [
    ...new Set(videoIds.filter((id, index) => videoIds.indexOf(id) !== index)),
  ];

  return {
    playlist: playlist.name ?? playlist.id,
    spotifyPlaylistId: playlist.id,
    total: results.length,
    matched: acceptedResults.length,
    unmatched: results.length - acceptedResults.length,
    rate: results.length ? Number((acceptedResults.length / results.length).toFixed(3)) : 0,
    duplicateVideos,
    results,
  };
}

/** YTM-safe target title: `<spotify name>.port`, capped at the API's 150 chars. */
export const portTitle = (name: string): string =>
  `${name
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, MAX_TITLE - '.port'.length)}.port`;

const chunk = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, index * size + size),
  );

/**
 * Creates the `.port` playlist and fills it in order, then verifies the readback.
 * Refuses to touch an existing playlist with the same title; on a verification
 * mismatch the new playlist is left in place for inspection, not silently kept.
 */
export async function materializePlaylist(
  ytm: YTMusic,
  report: PortReport,
  title = portTitle(report.playlist),
  options: { pauseMs?: number } = {},
): Promise<PortReceipt> {
  const library = await ytm.getLibraryPlaylists(500);
  const existing = library.find((playlist) => playlist.title === title);
  if (existing) {
    throw new Error(
      `ytm port: playlist "${title}" already exists (${existing.playlistId}); delete it or port under another name`,
    );
  }

  const seen = new Set<string>();
  let duplicatesSkipped = 0;
  const videoIds: string[] = [];
  for (const result of report.results) {
    if (!result.accepted || !result.match) continue;
    if (seen.has(result.match.videoId)) {
      duplicatesSkipped += 1;
      continue;
    }
    seen.add(result.match.videoId);
    videoIds.push(result.match.videoId);
  }
  if (!videoIds.length)
    throw new Error('ytm port: nothing matched — refusing to create an empty playlist');

  const playlistId = await ytm.createPlaylist(title, '', { privacyStatus: 'PRIVATE' });
  for (const batch of chunk(videoIds, ADD_CHUNK)) {
    await ytm.addPlaylistItems(playlistId, batch);
  }

  const pauseMs = options.pauseMs ?? READBACK_PAUSE_MS;
  let lastCount = 0;
  let lastIds: string[] = [];
  let lastError: unknown;
  for (let attempt = 0; attempt < READBACK_ATTEMPTS; attempt++) {
    try {
      const readback = await ytm.getPlaylist(playlistId, { limit: null });
      lastCount = readback.count;
      lastIds = readback.tracks
        .map((track) => track.videoId)
        .filter((id): id is string => id !== null);
      lastError = undefined;
      if (
        lastIds.length === videoIds.length &&
        lastIds.every((id, index) => id === videoIds[index])
      ) {
        return { playlistId, title, count: lastCount, orderVerified: true, duplicatesSkipped };
      }
    } catch (error) {
      // A new playlist can briefly 404 or come back without contents.
      lastError = error;
    }
    if (attempt < READBACK_ATTEMPTS - 1 && pauseMs) await pause(pauseMs * 2 ** attempt);
  }

  const detail = lastError instanceof Error ? `: ${lastError.message.slice(0, 200)}` : '';
  throw new Error(
    `ytm port: created ${playlistId} but readback did not match (${lastIds.length}/${videoIds.length}) after ` +
      `${READBACK_ATTEMPTS} attempts${detail}; playlist left for inspection`,
  );
}
