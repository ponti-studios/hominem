export { YTMusic, type YTMusicOptions } from './facade.ts';
export {
  callWithRetry,
  harvestFailureMessage,
  isAuthError,
  isYtmCommand,
  trackLine,
  YTM_COMMANDS,
} from './ops.ts';
export type { YtmCommand } from './ops.ts';
export { YTMusicError, YTMusicUserError } from './vendor/errors.ts';
export type {
  AddPlaylistItemsOptions,
  CreatePlaylistOptions,
  EditPlaylistOptions,
  GetPlaylistOptions,
  Playlist,
  PlaylistDetail,
  PlaylistItemRef,
  PlaylistTrack,
  PrivacyStatus,
  SearchOptions,
  SearchResult,
  Track,
} from './types.ts';
