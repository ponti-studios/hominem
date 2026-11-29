/** Result shapes `hominem ytm` prints (unchanged from the Python toolkit). */

export type PrivacyStatus = 'PRIVATE' | 'PUBLIC' | 'UNLISTED';

export interface Playlist {
  title: string | null;
  playlistId: string | null;
  count: number | null;
}

export interface Track {
  title: string | null;
  artists: string;
  videoId: string | null;
  setVideoId: string | null;
  duration: string | null;
}

export interface PlaylistTrack extends Track {
  album: string | null;
  likeStatus: string | null;
}

export interface PlaylistDetail {
  title: string | null;
  count: number;
  tracks: PlaylistTrack[];
}

export interface SearchResult extends Track {
  resultType: 'song';
  album: string | null;
}

export interface PlaylistItemRef {
  videoId: string;
  setVideoId: string;
}

export interface SearchOptions {
  filter?: 'songs' | 'videos';
  limit?: number;
}

export interface GetPlaylistOptions {
  limit?: number | null;
}

export interface CreatePlaylistOptions {
  privacyStatus?: PrivacyStatus;
  videoIds?: string[];
  sourcePlaylistId?: string;
}

export interface AddPlaylistItemsOptions {
  duplicates?: boolean;
}

export interface EditPlaylistOptions {
  title?: string;
  description?: string;
  privacyStatus?: PrivacyStatus;
  addPlaylistId?: string;
}

/** Passed through to the vendored client (fetch/timeout injection for tests). */
export interface YTMusicOptions {
  fetch?: typeof fetch;
  timeoutMs?: number;
  language?: string;
  location?: string;
  user?: string;
}
