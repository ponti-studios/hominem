import {
  FEEDBACK_TOKEN,
  MENU_ITEMS,
  NAVIGATION_BROWSE_ID,
  TEXT_RUN,
  TOGGLE_MENU,
  nav,
} from '../nav.ts';
import { has, isAscii, jsonEqual, or } from './py.ts';
import { DOT_SEPARATOR_RUN, getFlexColumnItem, getItemText, parseDuration } from './utils.ts';

export interface ArtistRef {
  name: string;
  id: string | null;
}

export interface AlbumRef {
  name: string;
  id: string | null;
}

export function parseArtistsRuns(runs: readonly any[]): ArtistRef[] {
  const artists: ArtistRef[] = [];
  for (let i = 0; i < runs.length; i += 2) {
    artists.push({ name: runs[i].text, id: nav(runs[i], NAVIGATION_BROWSE_ID, true) ?? null });
  }
  return artists;
}

export function parseSongArtists(data: any, index: number): ArtistRef[] {
  const flexItem = getFlexColumnItem(data, index);
  return flexItem ? parseArtistsRuns(flexItem.text.runs) : [];
}

const VIEWS_PREFIX = /^[^\p{Nd}]*?[\s:\uff1a\u200e-\u200f\u202a-\u202e]/u;
const STARTS_WITH_DIGIT = /^\p{Nd}/u;

export function parseViews(text: string): string | null {
  let prefixed = false;
  if (!/[a-zA-Z]/.test(text)) {
    const stripped = text.replace(VIEWS_PREFIX, '');
    prefixed = stripped !== text;
    text = stripped;
  }

  if (!STARTS_WITH_DIGIT.test(text)) return null;

  if (!prefixed && isAscii(text) && !text.includes(' ')) return null;

  const head = text.split(' ')[0]!.split('\u00a0');
  return head.slice(0, 2).join('\u00a0');
}

export type SongRun =
  | { type: 'album'; data: { name: string; id: string | null } }
  | { type: 'artist'; data: { name: string; id: string | null } }
  | { type: 'duration'; data: string }
  | { type: 'year'; data: string }
  | { type: 'views'; data: string };

const DURATION = /^(\p{Nd}+:)*\p{Nd}+:\p{Nd}+$/u;
const YEAR = /^\p{Nd}{4}$/u;

export function parseSongRun(run: any): SongRun {
  const text: string = run.text;

  if (has(run, 'navigationEndpoint')) {
    const item = {
      name: text,
      id: (nav(run, NAVIGATION_BROWSE_ID, true) ?? null) as string | null,
    };
    if (item.id && (item.id.startsWith('MPRE') || item.id.includes('release_detail'))) {
      return { type: 'album', data: item };
    }
    return { type: 'artist', data: item };
  }

  if (DURATION.test(text)) return { type: 'duration', data: text };
  if (YEAR.test(text)) return { type: 'year', data: text };
  const views = parseViews(text);
  if (views !== null) return { type: 'views', data: views };
  return { type: 'artist', data: { name: text, id: null } };
}

export interface SongRunsInfo {
  artists?: ArtistRef[];
  album?: AlbumRef;
  views?: string;
  duration?: string;
  duration_seconds?: number | null;
  year?: string;
}

export function parseSongRuns(runs: readonly any[], skipTypeSpec = false): SongRunsInfo {
  const parsed: SongRunsInfo = {};

  if (
    skipTypeSpec &&
    runs.length > 2 &&
    !has(runs[0], 'navigationEndpoint') &&
    parseSongRun(runs[0]).type === 'artist' &&
    jsonEqual(runs[1], DOT_SEPARATOR_RUN) &&
    ['artist', 'duration', 'views', 'year'].includes(parseSongRun(runs[2]).type)
  ) {
    runs = runs.slice(2);
  }

  runs.forEach((run, i) => {
    if (i % 2) return;
    const parsedRun = parseSongRun(run);
    switch (parsedRun.type) {
      case 'album':
        parsed.album = parsedRun.data;
        break;
      case 'artist':
        (parsed.artists ??= []).push(parsedRun.data);
        break;
      case 'views':
        parsed.views = parsedRun.data;
        break;
      case 'duration':
        parsed.duration = parsedRun.data;
        parsed.duration_seconds = parseDuration(parsedRun.data);
        break;
      case 'year':
        parsed.year = parsedRun.data;
        break;
    }
  });
  return parsed;
}

export function parseSongAlbum(data: any, index: number): AlbumRef | null {
  const flexItem = getFlexColumnItem(data, index);
  const browseId = nav(flexItem, [...TEXT_RUN, ...NAVIGATION_BROWSE_ID], true) ?? null;
  return flexItem ? { name: getItemText(data, index)!, id: browseId } : null;
}

export interface FeedbackTokens {
  add: string | null;
  remove: string | null;
}

export interface SongMenuData {
  inLibrary?: boolean;
  pinnedToListenAgain?: boolean;
  feedbackTokens?: FeedbackTokens;
  listenAgainFeedbackTokens?: { pin: string | null; unpin: string | null };
  feedbackToken?: string | null;
}

export function parseSongMenuData(data: any): SongMenuData {
  if (!has(data, 'menu')) return {};

  const songData: SongMenuData = {};
  for (const item of nav(data, MENU_ITEMS) as any[]) {
    const menuItem = or(
      nav(item, [TOGGLE_MENU], true),
      nav(item, ['menuServiceItemRenderer'], true),
    );
    if (menuItem == null) continue;

    songData.inLibrary ??= false;
    songData.pinnedToListenAgain ??= false;

    const currentIconType = or(
      nav(menuItem, ['defaultIcon', 'iconType'], true),
      nav(menuItem, ['icon', 'iconType'], true),
    );
    const feedbackToken = (endpointType: string): string | null =>
      nav(menuItem, [endpointType, ...FEEDBACK_TOKEN], true) ?? null;

    const isToggled = Boolean(menuItem.isToggled);

    switch (currentIconType) {
      case 'KEEP':
        songData.pinnedToListenAgain = isToggled;
        songData.listenAgainFeedbackTokens = {
          pin: feedbackToken('defaultServiceEndpoint'),
          unpin: feedbackToken('toggledServiceEndpoint'),
        };
        break;
      case 'KEEP_OFF':
        songData.pinnedToListenAgain = true;
        songData.listenAgainFeedbackTokens = {
          pin: feedbackToken('toggledServiceEndpoint'),
          unpin: feedbackToken('defaultServiceEndpoint'),
        };
        break;
      case 'BOOKMARK_BORDER':
        songData.inLibrary = isToggled;
        songData.feedbackTokens = {
          add: feedbackToken('defaultServiceEndpoint'),
          remove: feedbackToken('toggledServiceEndpoint'),
        };
        break;
      case 'BOOKMARK':
        songData.inLibrary = true;
        songData.feedbackTokens = {
          add: feedbackToken('toggledServiceEndpoint'),
          remove: feedbackToken('defaultServiceEndpoint'),
        };
        break;
      case 'REMOVE_FROM_HISTORY':
        songData.feedbackToken = feedbackToken('serviceEndpoint');
        break;
    }
  }
  return songData;
}

export type LikeStatus = 'LIKE' | 'DISLIKE' | 'INDIFFERENT';

export function parseLikeStatus(service: any): LikeStatus {
  const status = nav(service, ['likeEndpoint', 'status']);
  if (status === 'LIKE') return 'INDIFFERENT';
  if (status === 'INDIFFERENT') return 'LIKE';
  throw new SyntaxError(`Unexpected like endpoint status: ${String(status)}`);
}
