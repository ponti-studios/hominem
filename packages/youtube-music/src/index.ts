export { YTMusic, type YTMusicOptions } from './facade.ts';
export { AUTH_PATH, harvestChromeCookies } from './harvest.ts';
export type { HarvestOptions } from './harvest.ts';
export {
  callWithRetry,
  harvestFailureMessage,
  isAuthError,
  isYtmCommand,
  trackLine,
  YTM_COMMANDS,
} from './ops.ts';
export type { YtmCommand } from './ops.ts';
export { materializePlaylist, portTitle, resolvePlaylist } from './port.ts';
export type {
  PortMatch,
  PortPlaylist,
  PortReceipt,
  PortReport,
  PortScore,
  PortTrack,
  PortTrackResult,
} from './port.ts';
export { CLIENT_TTL_S, getClient, resetClientCache, runYtm, USAGE } from './ytm.ts';
export type { AuditEvent, AuditLogger, YtmDeps, YtmHost } from './ytm.ts';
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
