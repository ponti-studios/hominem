/**
 * The narrow surface `hominem ytm` is allowed to use.
 *
 * Everything below delegates to the vendored yt-music-node client
 * (`./vendor`, upstream 13bd449); this file only adapts result shapes to the
 * JSON the connector has always printed and enforces the auth-file rules.
 */
import { open } from 'node:fs/promises';

import type {
  AddPlaylistItemsOptions,
  CreatePlaylistOptions,
  EditPlaylistOptions,
  GetPlaylistOptions,
  Playlist,
  PlaylistDetail,
  PlaylistItemRef,
  PlaylistTrack,
  SearchOptions,
  SearchResult,
} from './types.ts';
import type { YTMusic as VendorYTMusic, YTMusicOptions as VendorOptions } from './vendor/client.ts';
import { YTMusic as VendorClient } from './vendor/client.ts';
import { YTMusicUserError } from './vendor/errors.ts';
import type {
  Playlist as VendorPlaylist,
  PlaylistItem,
  SearchResult as VendorSearchResult,
} from './vendor/types/results.ts';

export type YTMusicOptions = Omit<VendorOptions, 'auth'>;

const countOf = (value: string | undefined): number | null => {
  const parsed = Number.parseInt(String(value ?? '').replace(/[^0-9]/g, ''), 10);
  return Number.isNaN(parsed) ? null : parsed;
};

const artistsLine = (item: PlaylistItem): string =>
  (item.artists ?? [])
    .map((artist) => artist.name)
    .filter((name): name is string => typeof name === 'string')
    .join(', ');

const trackOf = (item: PlaylistItem): PlaylistTrack => ({
  title: item.title ?? null,
  artists: artistsLine(item),
  videoId: item.videoId ?? null,
  setVideoId: item.setVideoId ?? null,
  duration: item.duration ?? null,
  album: item.album?.name ?? null,
  likeStatus: item.likeStatus ?? null,
});

const songOf = (item: VendorSearchResult): SearchResult => ({
  title: item.title ?? null,
  artists: (item.artists ?? [])
    .map((artist) => artist.name)
    .filter((name): name is string => typeof name === 'string')
    .join(', '),
  videoId: item.videoId ?? null,
  setVideoId: null,
  duration: item.duration ?? null,
  resultType: 'song',
  album: item.album?.name ?? null,
});

export class YTMusic {
  readonly #client: VendorYTMusic;

  constructor(client: VendorYTMusic) {
    this.#client = client;
  }

  /** Reads a chmod-600 headers file produced by the Chrome harvest. Never logs its contents. */
  static async fromAuthFile(path: string, options: YTMusicOptions = {}): Promise<YTMusic> {
    // One handle for the permission check and the read, so the checked file is the read file.
    const file = await open(path, 'r');
    try {
      const { mode } = await file.stat();
      if (mode & 0o077) throw new YTMusicUserError(`auth file must be chmod 600: ${path}`);
      const raw = await file.readFile('utf8');
      let auth: Record<string, unknown>;
      try {
        auth = JSON.parse(raw);
      } catch {
        // Never surface the parser's snippet: it can quote cookie values.
        throw new YTMusicUserError(`auth file is not valid JSON: ${path}`);
      }
      return new YTMusic(new VendorClient({ ...options, auth }));
    } finally {
      await file.close();
    }
  }

  async getLibraryPlaylists(limit = 25, signal?: AbortSignal): Promise<Playlist[]> {
    const playlists = await this.#client.getLibraryPlaylists({ limit, signal });
    return playlists.map((playlist) => ({
      title: playlist.title,
      playlistId: playlist.playlistId,
      count: countOf(playlist.count),
    }));
  }

  async getPlaylist(
    playlistId: string,
    options: GetPlaylistOptions = {},
    signal?: AbortSignal,
  ): Promise<PlaylistDetail> {
    const limit = options.limit === undefined ? null : options.limit;
    return playlistDetail(await this.#client.getPlaylist(playlistId, { limit, signal }));
  }

  async search(
    query: string,
    options: SearchOptions = {},
    signal?: AbortSignal,
  ): Promise<SearchResult[]> {
    if (options.filter !== undefined && options.filter !== 'songs' && options.filter !== 'videos')
      throw new YTMusicUserError(`unsupported search filter: ${options.filter}`);
    const results = await this.#client.search(query, {
      filter: options.filter ?? 'songs',
      limit: options.limit ?? 20,
      signal,
    });
    return results
      .map(songOf)
      .filter((result) => result.videoId !== null)
      .slice(0, options.limit ?? 20);
  }

  async createPlaylist(
    title: string,
    description = '',
    options: CreatePlaylistOptions = {},
    signal?: AbortSignal,
  ): Promise<string> {
    const result = await this.#client.createPlaylist(title, description, {
      privacyStatus: options.privacyStatus ?? 'PRIVATE',
      ...(options.videoIds?.length ? { videoIds: options.videoIds } : {}),
      ...(options.sourcePlaylistId ? { sourcePlaylist: options.sourcePlaylistId } : {}),
      signal,
    });
    if (typeof result !== 'string')
      throw new YTMusicUserError('createPlaylist response missing playlistId');
    return result;
  }

  async addPlaylistItems(
    playlistId: string,
    videoIds: string[],
    options: AddPlaylistItemsOptions = {},
    signal?: AbortSignal,
  ): Promise<unknown> {
    return this.#client.addPlaylistItems(playlistId, {
      videoIds,
      duplicates: options.duplicates ?? false,
      signal,
    });
  }

  async editPlaylist(
    playlistId: string,
    options: EditPlaylistOptions,
    signal?: AbortSignal,
  ): Promise<unknown> {
    if (!options.title && !options.description && !options.privacyStatus && !options.addPlaylistId)
      throw new YTMusicUserError('editPlaylist requires at least one change');
    return this.#client.editPlaylist(playlistId, { ...options, signal });
  }

  async removePlaylistItems(
    playlistId: string,
    tracks: PlaylistItemRef[],
    signal?: AbortSignal,
  ): Promise<unknown> {
    if (!tracks.length) return { removed: 0 };
    return this.#client.removePlaylistItems(playlistId, tracks, { signal });
  }

  async deletePlaylist(playlistId: string, signal?: AbortSignal): Promise<unknown> {
    return this.#client.deletePlaylist(playlistId, { signal });
  }
}

const playlistDetail = (playlist: VendorPlaylist): PlaylistDetail => {
  const tracks = playlist.tracks.map(trackOf);
  return { title: playlist.title || null, count: tracks.length, tracks };
};
