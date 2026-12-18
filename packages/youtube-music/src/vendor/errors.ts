export class YTMusicError extends Error {
  override name = 'YTMusicError';
}

export class YTMusicUserError extends YTMusicError {
  override name = 'YTMusicUserError';
}

export interface ServerErrorDetails {
  status?: number;
  statusText?: string;
  reason?: string;
  body?: unknown;
  url?: string;
}

export class YTMusicServerError extends YTMusicError {
  override name = 'YTMusicServerError';
  readonly status: number | undefined;
  readonly statusText: string | undefined;
  readonly reason: string | undefined;
  readonly body: unknown;
  readonly url: string | undefined;

  constructor(message: string, details: ServerErrorDetails = {}, options?: ErrorOptions) {
    super(message, options);
    this.status = details.status;
    this.statusText = details.statusText;
    this.reason = details.reason;
    this.body = details.body;
    this.url = details.url;
  }
}

export class YTMusicGatedError extends YTMusicServerError {
  override name = 'YTMusicGatedError';
}

export class YTMusicNavigationError extends YTMusicError {
  override name = 'YTMusicNavigationError';
  readonly path: readonly PropertyKey[];
  readonly key: PropertyKey;

  constructor(path: readonly PropertyKey[], key: PropertyKey, found: unknown) {
    super(
      `Unable to find ${JSON.stringify(String(key))} using path ${JSON.stringify(path.map(String))} on ${preview(found)}`,
    );
    this.path = path;
    this.key = key;
  }
}

function preview(value: unknown): string {
  let text: string;
  try {
    text = JSON.stringify(value) ?? String(value);
  } catch {
    text = String(value);
  }
  return text.length > 300 ? `${text.slice(0, 300)}…` : text;
}
