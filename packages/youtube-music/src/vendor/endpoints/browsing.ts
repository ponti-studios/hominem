import { YTM_DOMAIN } from '../constants.ts';
import {
  MOBILE_CLIENT,
  type CallOptions,
  type ClientContext,
  type LimitOptions,
} from '../context.ts';
import { getContinuations, getReloadableContinuationParams } from '../continuations.ts';
import { YTMusicError, YTMusicUserError } from '../errors.ts';
import {
  CAROUSEL,
  CAROUSEL_CONTENTS,
  CONTENT,
  CREDITS_SECTIONS,
  DESCRIPTION,
  DESCRIPTION_RUN_LIST,
  DESCRIPTION_SHELF,
  GRID,
  GRID_ITEMS,
  HEADER_MUSIC_VISUAL,
  HEADER_SIDE,
  MULTI_SELECT,
  MUSIC_SHELF,
  NAVIGATION_BROWSE_ID,
  NAVIGATION_PLAYLIST_ID,
  NAVIGATION_WATCH_PLAYLIST_ID,
  RUN_TEXT,
  SECTION,
  SECTION_LIST,
  SECTION_LIST_CONTINUATION,
  SECTION_LIST_ITEM,
  SINGLE_COLUMN_TAB,
  SUBTITLE_RUNS,
  TAB_CONTENT,
  TASTE_PROFILE_ARTIST,
  TASTE_PROFILE_ITEMS,
  THUMBNAILS,
  TIMESTAMPED_LYRICS,
  TITLE,
  TITLE_TEXT,
  TWO_COLUMN_RENDERER,
  findObjectByKey,
  nav,
} from '../nav.ts';
import { parseAlbumHeader2024 } from '../parsers/albums.ts';
import {
  parseAlbum,
  parseContentList,
  parseMixedContent,
  parsePlaylist,
  parseVideo,
} from '../parsers/browsing.ts';
import { getSongCreditSectionMap, parseChannelContents } from '../parsers/i18n.ts';
import { parseAlbums } from '../parsers/library.ts';
import { parsePlaylistItems } from '../parsers/playlists.ts';
import { has, or, pyInt } from '../parsers/py.ts';
import { parseDescriptionRuns, sumTotalDuration } from '../parsers/utils.ts';
import type { JsonObject } from '../types/json.ts';
import type {
  Album,
  AlbumSummary,
  Artist,
  HomeSection,
  Lyrics,
  PlaylistSummary,
  SongCredits,
  SongPlayerResponse,
  TasteProfile,
  TimedLyrics,
  User,
  VideoSummary,
} from '../types/results.ts';

export type ArtistOrder = 'Recency' | 'Popularity' | 'Alphabetical order';

export interface HomeOptions extends CallOptions {
  limit?: number;
}

export interface ArtistAlbumsOptions extends LimitOptions {
  order?: ArtistOrder;
}

export interface GetSongOptions extends CallOptions {
  signatureTimestamp?: number;
}

export interface LyricsOptions extends CallOptions {
  timestamps?: boolean;
}

export interface SignatureTimestampOptions extends CallOptions {
  url?: string;
}

export interface SetTasteProfileOptions extends CallOptions {
  tasteProfile?: TasteProfile;
}

const BASEJS_TTL_MS = 60 * 60 * 1000;

export function getDatestamp(now: number = Date.now()): number {
  return Math.floor(now / 86_400_000);
}

export const browsingMethods = {
  async getHome(this: ClientContext, options: HomeOptions = {}): Promise<HomeSection[]> {
    const { limit = 3, signal } = options;
    const body = { browseId: 'FEmusic_home' };
    const response = await this.sendRequest('browse', body, { signal });
    const home = parseMixedContent(nav(response, [...SINGLE_COLUMN_TAB, ...SECTION_LIST]));

    const sectionList = nav(response, [...SINGLE_COLUMN_TAB, 'sectionListRenderer']);
    if (has(sectionList, 'continuations')) {
      const requestFn = (additionalParams: string) =>
        this.sendRequest('browse', body, { additionalParams, signal });
      home.push(
        ...(await getContinuations(
          sectionList,
          'sectionListContinuation',
          limit - home.length,
          requestFn,
          parseMixedContent,
        )),
      );
    }
    return home as HomeSection[];
  },

  async getArtist(
    this: ClientContext,
    channelId: string,
    options: CallOptions = {},
  ): Promise<Artist> {
    channelId = channelId.startsWith('MPLA') ? channelId.slice(4) : channelId;
    const response = await this.sendRequest(
      'browse',
      { browseId: channelId },
      { signal: options.signal },
    );
    const results: any[] =
      nav(response, [...SINGLE_COLUMN_TAB, ...SECTION_LIST], true) ??
      nav(response, [...TWO_COLUMN_RENDERER, ...TAB_CONTENT, ...SECTION_LIST]);

    const artist: Record<string, any> = { description: null, descriptionRuns: [], views: null };
    const header = nav(response, ['header', 'musicImmersiveHeaderRenderer']);
    artist.name = nav(header, TITLE_TEXT);

    const descriptionShelf = findObjectByKey(results, DESCRIPTION_SHELF[0], undefined, true);
    if (descriptionShelf) {
      const [description, descriptionRuns] = parseDescriptionRuns(
        nav(descriptionShelf, DESCRIPTION_RUN_LIST),
      );
      artist.description = description;
      artist.descriptionRuns = descriptionRuns;
      artist.views = has(descriptionShelf, 'subheader')
        ? nav(descriptionShelf, ['subheader', 'runs', 0, 'text'])
        : null;
    }

    const subscriptionButton = nav(header, ['subscriptionButton', 'subscribeButtonRenderer']);
    artist.channelId = subscriptionButton.channelId;
    artist.shuffleId = nav(
      header,
      ['playButton', 'buttonRenderer', ...NAVIGATION_PLAYLIST_ID],
      true,
    );
    const radioButton = nav(header, ['startRadioButton', 'buttonRenderer'], true);
    artist.radioId = or(
      nav(radioButton, NAVIGATION_PLAYLIST_ID, true),
      nav(radioButton, NAVIGATION_WATCH_PLAYLIST_ID, true),
    );
    artist.subscribers = nav(subscriptionButton, ['subscriberCountText', 'runs', 0, 'text'], true);
    const monthlyListeners: string | null = nav(
      header,
      ['monthlyListenerCount', 'runs', 0, 'text'],
      true,
    );
    artist.monthlyListeners = monthlyListeners
      ? monthlyListeners.replace(' monthly audience', '')
      : null;
    artist.subscribed = subscriptionButton.subscribed;
    artist.thumbnails = nav(header, THUMBNAILS, true);
    artist.songs = { browseId: null };
    if (results.length > 0 && has(results[0], 'musicShelfRenderer')) {
      const musicShelf = nav(results[0], MUSIC_SHELF);
      if (has(nav(musicShelf, TITLE), 'navigationEndpoint')) {
        artist.songs.browseId = nav(musicShelf, [...TITLE, ...NAVIGATION_BROWSE_ID]);
      }
      artist.songs.results = parsePlaylistItems(musicShelf.contents);
    }

    Object.assign(artist, parseChannelContents(results, this.t));
    return artist as Artist;
  },

  async getArtistAlbums(
    this: ClientContext,
    channelId: string,
    params: string,
    options: ArtistAlbumsOptions = {},
  ): Promise<AlbumSummary[]> {
    const { limit = 100, order, signal } = options;
    const body = { browseId: channelId, params };
    let response = await this.sendRequest('browse', body, { signal });
    const requestFn = (additionalParams: string) =>
      this.sendRequest('browse', body, { additionalParams, signal });

    let results: any;
    if (order) {
      const sortOptions: any[] = nav(response, [
        ...SINGLE_COLUMN_TAB,
        ...SECTION,
        ...HEADER_SIDE,
        'endItems',
        0,
        'musicSortFilterButtonRenderer',
        'menu',
        'musicMultiSelectMenuRenderer',
        'options',
      ]);
      const option = sortOptions.find(
        (o) =>
          String(nav(o, [...MULTI_SELECT, ...TITLE_TEXT])).toLowerCase() === order.toLowerCase(),
      );
      if (!option) throw new YTMusicUserError(`Invalid order parameter ${order}`);
      const continuation = nav(option, [
        ...MULTI_SELECT,
        'selectedCommand',
        'commandExecutorCommand',
        'commands',
        -1,
        'browseSectionListReloadEndpoint',
      ]);
      response = await requestFn(
        getReloadableContinuationParams({ continuations: [continuation.continuation] }),
      );
      results = nav(response, [...SECTION_LIST_CONTINUATION, ...CONTENT]);
    } else {
      results = nav(response, [...SINGLE_COLUMN_TAB, ...SECTION_LIST_ITEM]);
    }

    const contents = or(nav(results, GRID_ITEMS, true), null) ?? nav(results, CAROUSEL_CONTENTS);
    const albums = parseAlbums(contents);

    const grid = nav(results, GRID, true);
    if (has(grid, 'continuations')) {
      const remaining = limit == null ? null : limit - albums.length;
      albums.push(
        ...(await getContinuations(grid, 'gridContinuation', remaining, requestFn, parseAlbums)),
      );
    }
    return albums as AlbumSummary[];
  },

  async getUser(this: ClientContext, channelId: string, options: CallOptions = {}): Promise<User> {
    const response = await this.sendRequest(
      'browse',
      { browseId: channelId },
      { signal: options.signal },
    );
    const user: Record<string, any> = {
      name: nav(response, [...HEADER_MUSIC_VISUAL, ...TITLE_TEXT]),
    };
    Object.assign(
      user,
      parseChannelContents(nav(response, [...SINGLE_COLUMN_TAB, ...SECTION_LIST]), this.t),
    );
    return user as User;
  },

  async getUserPlaylists(
    this: ClientContext,
    channelId: string,
    params: string,
    options: CallOptions = {},
  ): Promise<PlaylistSummary[]> {
    const response = await this.sendRequest(
      'browse',
      { browseId: channelId, params },
      { signal: options.signal },
    );
    const results = nav(
      response,
      [...SINGLE_COLUMN_TAB, ...SECTION_LIST_ITEM, ...GRID_ITEMS],
      true,
    );
    return results?.length ? (parseContentList(results, parsePlaylist) as PlaylistSummary[]) : [];
  },

  async getUserVideos(
    this: ClientContext,
    channelId: string,
    params: string,
    options: CallOptions = {},
  ): Promise<VideoSummary[]> {
    const response = await this.sendRequest(
      'browse',
      { browseId: channelId, params },
      { signal: options.signal },
    );
    const results = nav(
      response,
      [...SINGLE_COLUMN_TAB, ...SECTION_LIST_ITEM, ...GRID_ITEMS],
      true,
    );
    return results?.length ? (parseContentList(results, parseVideo) as VideoSummary[]) : [];
  },

  async getAlbumBrowseId(
    this: ClientContext,
    audioPlaylistId: string,
    options: CallOptions = {},
  ): Promise<string | null> {
    const response = await this.sendGetRequest(`${YTM_DOMAIN}/playlist`, {
      params: { list: audioPlaylistId },
      signal: options.signal,
    });
    return extractAlbumBrowseId(response.text);
  },

  async getAlbum(this: ClientContext, browseId: string, options: CallOptions = {}): Promise<Album> {
    if (!browseId || !browseId.startsWith('MPRE')) {
      throw new YTMusicUserError('Invalid album browseId provided, must start with MPRE.');
    }
    const response = await this.sendRequest('browse', { browseId }, { signal: options.signal });
    const album = parseAlbumHeader2024(response);

    const results = nav(response, [
      ...TWO_COLUMN_RENDERER,
      'secondaryContents',
      ...SECTION_LIST_ITEM,
      ...MUSIC_SHELF,
    ]);
    album.tracks = parsePlaylistItems(results.contents, true);

    const secondaryCarousels: any[] = or(
      nav(response, [...TWO_COLUMN_RENDERER, 'secondaryContents', ...SECTION_LIST], true),
      [],
    );
    for (const section of secondaryCarousels.slice(1)) {
      const carousel = nav(section, CAROUSEL);
      const key = (
        {
          COLLECTION_STYLE_ITEM_SIZE_SMALL: 'related_recommendations',
          COLLECTION_STYLE_ITEM_SIZE_MEDIUM: 'other_versions',
        } as Record<string, string>
      )[carousel.itemSize];
      if (key) album[key] = parseContentList(carousel.contents, parseAlbum);
    }

    album.duration_seconds = sumTotalDuration(album);
    for (const track of album.tracks) {
      track.album = album.title;
      track.artists = or(track.artists, album.artists);
    }
    return album as Album;
  },

  async getSongCredits(
    this: ClientContext,
    browseId: string,
    options: CallOptions = {},
  ): Promise<SongCredits> {
    if (!browseId || !browseId.startsWith('MPTC')) {
      throw new YTMusicUserError('Invalid song credits browseId provided, must start with MPTC.');
    }
    const response = await this.sendRequest('browse', { browseId }, { signal: options.signal });
    const credits: Record<string, any> = { other_sections: [] };
    const sectionMap = getSongCreditSectionMap(this.t);
    for (const section of nav(response, CREDITS_SECTIONS) as any[]) {
      const content = nav(section, ['dismissableDialogContentSectionRenderer']);
      const localName: string = nav(content, TITLE_TEXT);
      const runs: any[] = nav(content, SUBTITLE_RUNS);
      const sectionData = {
        localized_title: localName,
        data: runs.filter((_, i) => i % 2 === 0).map((item) => item.text),
      };
      const key = sectionMap[localName];
      if (key !== undefined) credits[key] = sectionData;
      else credits.other_sections.push(sectionData);
    }
    return credits as SongCredits;
  },

  async getSong(
    this: ClientContext,
    videoId: string,
    options: GetSongOptions = {},
  ): Promise<SongPlayerResponse> {
    const signatureTimestamp = options.signatureTimestamp || getDatestamp() - 1;
    const response = await this.sendRequest(
      'player',
      { playbackContext: { contentPlaybackContext: { signatureTimestamp } }, video_id: videoId },
      { signal: options.signal },
    );
    const keys = [
      'videoDetails',
      'playabilityStatus',
      'streamingData',
      'microformat',
      'playbackTracking',
    ];
    return Object.fromEntries(
      Object.entries(response).filter(([k]) => keys.includes(k)),
    ) as SongPlayerResponse;
  },

  async getSongRelated(
    this: ClientContext,
    browseId: string,
    options: CallOptions = {},
  ): Promise<HomeSection[]> {
    if (!browseId) throw new YTMusicUserError('Invalid browseId provided.');
    const response = await this.sendRequest('browse', { browseId }, { signal: options.signal });
    return parseMixedContent(nav(response, ['contents', ...SECTION_LIST])) as HomeSection[];
  },

  async getLyrics(
    this: ClientContext,
    browseId: string,
    options: LyricsOptions = {},
  ): Promise<Lyrics | TimedLyrics | null> {
    if (!browseId)
      throw new YTMusicUserError('Invalid browseId provided. This song might not have lyrics.');
    const { timestamps = false, signal } = options;
    const response = await this.sendRequest(
      'browse',
      { browseId },
      timestamps ? { client: MOBILE_CLIENT, signal } : { signal },
    );

    const data = timestamps ? nav(response, TIMESTAMPED_LYRICS, true) : null;
    if (data !== null) {
      if (!has(data, 'timedLyricsData')) return null;
      const rawLyrics: any[] = data.timedLyricsData;
      const source = data.sourceMessage ?? null;
      if (rawLyrics.every((raw) => has(raw, 'cueRange'))) {
        return { lyrics: rawLyrics.map(parseLyricLine), source, hasTimestamps: true };
      }
      return {
        lyrics: rawLyrics.map((raw) => raw.lyricLine).join('\n'),
        source,
        hasTimestamps: false,
      };
    }

    const lyrics = nav(
      response,
      ['contents', ...SECTION_LIST_ITEM, ...DESCRIPTION_SHELF, ...DESCRIPTION],
      true,
    );
    if (lyrics === null) return null;
    return {
      lyrics,
      source: nav(
        response,
        ['contents', ...SECTION_LIST_ITEM, ...DESCRIPTION_SHELF, ...RUN_TEXT],
        true,
      ),
      hasTimestamps: false,
    };
  },

  getBasejsUrl(this: ClientContext, options: CallOptions = {}): Promise<string> {
    return this.memo('basejs-url', BASEJS_TTL_MS, async () => {
      const response = await this.sendGetRequest(YTM_DOMAIN, { signal: options.signal });
      const match = /jsUrl"\s*:\s*"([^"]+)"/.exec(response.text);
      if (!match) throw new YTMusicError('Could not identify the URL for base.js player.');
      return YTM_DOMAIN + match[1];
    });
  },

  getSignatureTimestamp(
    this: ClientContext,
    options: SignatureTimestampOptions = {},
  ): Promise<number> {
    const fetchTimestamp = async () => {
      const url = options.url ?? (await browsingMethods.getBasejsUrl.call(this, options));
      const response = await this.sendGetRequest(url, { signal: options.signal });
      const match = /signatureTimestamp[:=](\d+)/.exec(response.text);
      if (!match) throw new YTMusicError('Unable to identify the signatureTimestamp.');
      return Number(match[1]);
    };
    return options.url
      ? fetchTimestamp()
      : this.memo('signature-timestamp', BASEJS_TTL_MS, fetchTimestamp);
  },

  async getTasteProfile(this: ClientContext, options: CallOptions = {}): Promise<TasteProfile> {
    this.checkAuth();
    const response = await this.sendRequest(
      'browse',
      { browseId: 'FEmusic_tastebuilder' },
      { signal: options.signal },
    );
    const profiles: Record<string, { selectionValue: string; impressionValue: string }> = {};
    for (const itemList of nav(response, TASTE_PROFILE_ITEMS) as any[]) {
      for (const item of nav(itemList, ['tastebuilderItemListRenderer', 'contents']) as any[]) {
        const renderer = item.tastebuilderItemRenderer;
        const artist = nav(renderer, [...TASTE_PROFILE_ARTIST, 0, 'text']);
        profiles[artist] = {
          selectionValue: renderer.selectionFormValue,
          impressionValue: renderer.impressionFormValue,
        };
      }
    }
    return profiles;
  },

  async setTasteProfile(
    this: ClientContext,
    artists: readonly string[],
    options: SetTasteProfileOptions = {},
  ): Promise<void> {
    this.checkAuth();
    const profile =
      options.tasteProfile ?? (await browsingMethods.getTasteProfile.call(this, options));
    const formData = {
      impressionValues: Object.values(profile).map((p) => p.impressionValue),
      selectedValues: artists.map((artist) => {
        const entry = profile[artist];
        if (!entry) throw new YTMusicUserError(`The artist ${artist} was not present in taste!`);
        return entry.selectionValue;
      }),
    };
    await this.sendRequest('browse', { browseId: 'FEmusic_home', formData } as JsonObject, {
      signal: options.signal,
      retry: false,
    });
  },
};

export type BrowsingMethods = typeof browsingMethods;

function parseLyricLine(raw: any) {
  const cueRange = nav(raw, ['cueRange']);
  return {
    text: nav(raw, ['lyricLine']) as string,
    start_time: pyInt(String(cueRange.startTimeMilliseconds)),
    end_time: pyInt(String(cueRange.endTimeMilliseconds)),
    id: pyInt(String(nav(cueRange, ['metadata', 'id']))),
  };
}

export function extractAlbumBrowseId(html: string): string | null {
  const decoded = html.replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|[^xu])/g, (_, esc: string) =>
    esc.length > 1 ? String.fromCharCode(Number.parseInt(esc.slice(1), 16)) : esc,
  );
  const match = /"(MPRE.+?)"/.exec(decoded);
  return match ? match[1]! : null;
}
