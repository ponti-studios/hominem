import type { Track } from './types.ts';

export const YTM_COMMANDS = [
  'status',
  'playlists',
  'playlist',
  'search',
  'create',
  'add',
  'add-playlist',
  'remove',
  'edit',
  'delete',
  'reauth',
  'port',
] as const;

export type YtmCommand = (typeof YTM_COMMANDS)[number];

export const isYtmCommand = (value: string | undefined): value is YtmCommand =>
  value !== undefined && (YTM_COMMANDS as readonly string[]).includes(value);

/** Python track_line(): raw track -> CLI output shape. */
export const trackLine = (t: Partial<Track> | null | undefined): Track => ({
  title: t?.title ?? null,
  artists: t?.artists ?? '',
  videoId: t?.videoId ?? null,
  setVideoId: t?.setVideoId ?? null,
  duration: t?.duration ?? null,
});

export const isAuthError = (error: unknown): boolean => {
  if (typeof error === 'object' && error !== null) {
    const { status } = error as { status?: unknown };
    if (status === 401 || status === 403) return true;
  }
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.includes('401') ||
    msg.includes('403') ||
    msg.includes('Unauthorized') ||
    msg.toLowerCase().includes('not signed in') ||
    msg.toLowerCase().includes('provide authentication')
  );
};

/** Python call(): one retry with a forced (re-harvested) client on auth errors, else rethrow. */
export const callWithRetry = async <TClient, TResult>(
  fn: (client: TClient) => Promise<TResult> | TResult,
  getClient: (force?: boolean) => Promise<TClient> | TClient,
): Promise<TResult> => {
  try {
    return await fn(await getClient(false));
  } catch (error) {
    if (isAuthError(error)) return fn(await getClient(true));
    throw error;
  }
};

export const harvestFailureMessage = (attempts: readonly string[]): string =>
  `cookie harvest failed | ${attempts.join(' | ')}`;
