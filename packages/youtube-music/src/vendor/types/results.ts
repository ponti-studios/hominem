import type { Description } from '../parsers/podcasts.ts';
import type { AlbumRef, ArtistRef, FeedbackTokens, LikeStatus } from '../parsers/songs.ts';
import type { TextRun } from '../parsers/utils.ts';

export type { AlbumRef, ArtistRef, Description, FeedbackTokens, LikeStatus, TextRun };
export type { DescriptionElement } from '../parsers/podcasts.ts';

export interface Thumbnail {
  url: string;
  width: number;
  height: number;
}

export type VideoType =
  | 'MUSIC_VIDEO_TYPE_OMV'
  | 'MUSIC_VIDEO_TYPE_UGC'
  | 'MUSIC_VIDEO_TYPE_ATV'
  | 'MUSIC_VIDEO_TYPE_OFFICIAL_SOURCE_MUSIC'
  | 'MUSIC_VIDEO_TYPE_PODCAST_EPISODE'
  | (string & {});

export type PrivacyStatus = 'PUBLIC' | 'PRIVATE' | 'UNLISTED';

export interface SongInfo {
  artists?: ArtistRef[];
  album?: AlbumRef;
  views?: string;
  duration?: string;
  duration_seconds?: number | null;
  year?: string;
}

export interface ListenAgainFeedbackTokens {
  pin: string | null;
  unpin: string | null;
}

export interface PlaylistItem {
  videoId: string | null;
  title: string | null;
  artists: ArtistRef[] | null;
  album: AlbumRef | null;
  likeStatus: LikeStatus | null;
  inLibrary: boolean | null;
  pinnedToListenAgain: boolean | null;
  feedbackTokens?: FeedbackTokens;
  listenAgainFeedbackTokens?: ListenAgainFeedbackTokens;
  feedbackToken?: string | null;
  thumbnails: Thumbnail[] | null;
  isAvailable: boolean;
  isExplicit: boolean;
  videoType: VideoType | null;
  views: string | null;
  communityVoteStatus: { netVoteValue: number; status: string } | null;
  trackNumber?: number | null;
  duration?: string;
  duration_seconds?: number | null;
  setVideoId?: string;
  creditsBrowseId?: string;
}

export interface HomeSection {
  title: string | null;
  contents: any[] | string;
}

export interface AlbumSummary {
  title: string;
  browseId: string;
  playlistId?: string | null;
  audioPlaylistId?: string | null;
  artists?: { id: string | null; name: string | null }[] | ArtistRef[];
  thumbnails: Thumbnail[] | null;
  isExplicit?: boolean;
  type?: string;
  year?: string;
}

export interface PlaylistSummary {
  title: string | null;
  playlistId: string;
  thumbnails: Thumbnail[] | null;
  owned?: boolean;
  description?: string;
  count?: string;
  author?: ArtistRef[];
}

export interface VideoSummary {
  title: string;
  videoId: string;
  artists: ArtistRef[];
  playlistId: string | null;
  thumbnails: Thumbnail[] | null;
  views: string;
}

export interface RelatedArtist {
  title: string;
  browseId: string;
  subscribers: string | null;
  thumbnails: Thumbnail[] | null;
}

export interface ChannelSection<T> {
  browseId: string | null;
  params?: string | null;
  results: T[];
}

export interface ChannelContents {
  albums?: ChannelSection<AlbumSummary>;
  singles?: ChannelSection<AlbumSummary>;
  shows?: ChannelSection<AlbumSummary>;
  videos?: ChannelSection<VideoSummary>;
  playlists?: ChannelSection<PlaylistSummary>;
  related?: ChannelSection<RelatedArtist>;
  episodes?: ChannelSection<EpisodeSummary>;
  podcasts?: ChannelSection<PodcastSummary>;
}

export interface Artist extends ChannelContents {
  name: string;
  description: string | null;
  descriptionRuns: TextRun[];
  views: string | null;
  channelId: string;
  shuffleId: string | null;
  radioId: string | null;
  subscribers: string | null;
  monthlyListeners: string | null;
  subscribed: boolean;
  thumbnails: Thumbnail[] | null;
  songs: { browseId: string | null; results?: PlaylistItem[] };
}

export interface User extends ChannelContents {
  name: string;
}

export interface Album extends Omit<SongInfo, 'artists' | 'album'> {
  title: string;
  type: string;
  thumbnails: Thumbnail[] | null;
  isExplicit: boolean;
  description: string;
  descriptionRuns: TextRun[];
  artists: ArtistRef[] | null;
  year?: string;
  trackCount?: number | null;
  duration: string;
  audioPlaylistId: string | null;
  likeStatus: LikeStatus;
  tracks: (Omit<PlaylistItem, 'album'> & { album: string })[];
  other_versions?: AlbumSummary[];
  related_recommendations?: AlbumSummary[];
  duration_seconds: number;
}

export interface CreditsSection {
  localized_title: string;
  data: string[];
}

export interface SongCredits {
  performed_by?: CreditsSection;
  written_by?: CreditsSection;
  produced_by?: CreditsSection;
  music_metadata_provided_by?: CreditsSection;
  other_sections: CreditsSection[];
}

export interface SongPlayerResponse {
  videoDetails?: any;
  playabilityStatus?: any;
  streamingData?: any;
  microformat?: any;
  playbackTracking?: any;
}

export interface LyricLine {
  text: string;
  start_time: number;
  end_time: number;
  id: number;
}

export interface Lyrics {
  lyrics: string;
  source: string | null;
  hasTimestamps: false;
}

export interface TimedLyrics {
  lyrics: LyricLine[];
  source: string | null;
  hasTimestamps: true;
}

export type TasteProfile = Record<string, { selectionValue: string; impressionValue: string }>;

export interface PodcastSummary {
  title: string;
  channel: { id: string | null; name: string | null };
  browseId: string;
  podcastId: string | null;
  thumbnails: Thumbnail[] | null;
}

export interface EpisodeSummary {
  index: number | null;
  title: string;
  description: string | null;
  duration: string | null;
  videoId: string | null;
  browseId: string | null;
  videoType: VideoType | null;
  date: string | null;
  thumbnails: Thumbnail[] | null;
}

export interface Channel extends ChannelContents {
  title: string;
  thumbnails: Thumbnail[] | null;
}

export interface PodcastAuthor {
  name: string | null;
  id: string | null;
}

export interface Podcast {
  author: PodcastAuthor | null;
  title: string;
  thumbnails: Thumbnail[] | null;
  description: string | null;
  saved: boolean;
  episodes: EpisodeSummary[];
}

export interface Episode {
  author: PodcastAuthor | null;
  title: string;
  thumbnails: Thumbnail[] | null;
  date: string;
  duration: string | null;
  progressPercentage: number;
  saved: boolean;
  playlistId: string | null;
  description: Description | null;
}

export interface PlaylistAuthor {
  name: string;
  id: string | null;
}

export interface Playlist {
  id: string;
  owned: boolean;
  privacy: PrivacyStatus;
  title: string;
  thumbnails: Thumbnail[] | null;
  description: string | null;
  author?: PlaylistAuthor;
  collaborators?: { text: string; avatars: Thumbnail[] };
  year?: string | null;
  views: number | null;
  duration: string | null;
  trackCount: number | null;
  tracks: PlaylistItem[];
  related: PlaylistSummary[];
  suggestions?: PlaylistItem[];
  duration_seconds: number;
}

export interface EpisodesPlaylist extends Omit<
  Playlist,
  'id' | 'tracks' | 'related' | 'duration_seconds'
> {
  episodes: EpisodeSummary[];
}

export interface SearchResult extends SongInfo {
  category: string | null;
  resultType: string | null;
  title?: string | null;
  videoId?: string | null;
  videoType?: VideoType | null;
  browseId?: string | null;
  playlistId?: string | null;
  thumbnails: Thumbnail[] | null;
  isExplicit?: boolean;
  isAvailable?: boolean;
  [key: string]: unknown;
}

export interface SearchSuggestion {
  text: string;
  runs: any[];
  fromHistory: boolean;
  feedbackToken: string | null;
}

export interface WatchTrack extends SongInfo {
  videoId: string;
  title: string;
  length: string | null;
  thumbnail: Thumbnail[] | null;
  likeStatus: LikeStatus | null;
  videoType: VideoType | null;
  inLibrary: boolean | null;
  feedbackTokens: FeedbackTokens | null;
  pinnedToListenAgain: boolean | null;
  listenAgainFeedbackTokens: ListenAgainFeedbackTokens | null;
  counterpart?: WatchTrack;
}

export interface WatchPlaylist {
  tracks: WatchTrack[];
  playlistId: string | null;
  lyrics: string | null;
  related: string | null;
}

export interface ChartPlaylist {
  title: string;
  playlistId: string;
  thumbnails: Thumbnail[] | null;
}

export interface ChartArtist {
  title: string;
  browseId: string;
  subscribers: string | null;
  thumbnails: Thumbnail[] | null;
  rank: string | null;
  trend: 'up' | 'down' | 'neutral' | null;
}

export interface Charts {
  countries: { selected: { text: string }; options: string[] };
  videos?: ChartPlaylist[];
  daily?: ChartPlaylist[];
  weekly?: ChartPlaylist[];
  genres?: ChartPlaylist[];
  languages?: ChartPlaylist[];
  artists?: ChartArtist[];
}

export interface MoodCategory {
  title: string;
  params: string;
}

export type MoodCategories = Record<string, MoodCategory[]>;

export interface Explore {
  new_releases?: AlbumSummary[];
  moods_and_genres?: MoodCategory[];
  top_episodes?: any[];
  new_videos?: VideoSummary[];
  top_songs?: { playlist: string; items: any[] };
  trending?: { playlist: string; items: any[] };
}

export interface LibraryPlaylist {
  title: string | null;
  playlistId: string;
  thumbnails: Thumbnail[] | null;
  owned?: boolean;
  description?: string;
  count?: string;
  author?: ArtistRef[];
}

export interface LibraryArtist {
  browseId: string;
  artist: string | null;
  type?: 'artist' | 'channel';
  shuffleId?: string;
  radioId?: string;
  subscribers?: string;
  songs?: string;
  thumbnails: Thumbnail[] | null;
}

export interface HistoryItem extends PlaylistItem {
  played: string;
  feedbackToken?: string | null;
}

export interface AccountInfo {
  accountName: string;
  channelHandle: string | null;
  accountPhotoUrl: string;
}

export interface UploadedSong {
  entityId: string;
  videoId: string;
  title: string | null;
  duration: string | null;
  duration_seconds: number | null;
  artists: ArtistRef[];
  album: AlbumRef | null;
  likeStatus: LikeStatus;
  thumbnails: Thumbnail[] | null;
}
