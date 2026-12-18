import { YTMusicServerError } from './errors.ts';

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface RetryOptions {
  retries?: number;
  minDelayMs?: number;
  maxDelayMs?: number;
}

export type RequestBody = string | Blob | Uint8Array<ArrayBuffer>;

export interface RequestEvent {
  method: string;
  url: string;
  headers: Headers;
  body: RequestBody | undefined;
  attempt: number;
}

export interface ResponseEvent {
  method: string;
  url: string;
  status: number;
  durationMs: number;
  attempt: number;
  text: string;
}

export interface HttpHooks {
  onRequest?(event: RequestEvent): void;
  onResponse?(event: ResponseEvent): void;
}

export interface HttpConfig {
  fetch: FetchLike;
  timeoutMs: number;
  retry: Required<RetryOptions>;
  hooks: HttpHooks;
}

export interface HttpResponse {
  status: number;
  statusText: string;
  ok: boolean;
  headers: Headers;
  url: string;
  text: string;
}

export interface SendOptions {
  method: 'GET' | 'POST';
  headers: Headers;
  body?: RequestBody | undefined;
  signal?: AbortSignal | undefined;
  retryable: boolean;
  timeoutMs?: number | undefined;
}

const HEADERS_OVERFLOW_MESSAGE =
  "Network error: the response headers are larger than Node's limit (http.maxHeaderSize, 16 KB by default). " +
  "music.youtube.com sends more than that on some Node versions' fetch. Pass `visitorData` to skip the " +
  'homepage lookup, or raise the limit with NODE_OPTIONS=--max-http-header-size=65536.';

function isHeadersOverflow(error: unknown): boolean {
  for (let current = error, depth = 0; current && depth < 5; depth++) {
    if ((current as { code?: unknown }).code === 'UND_ERR_HEADERS_OVERFLOW') return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);

export function resolveRetry(
  retry: number | RetryOptions | false | undefined,
): Required<RetryOptions> {
  const defaults = { retries: 0, minDelayMs: 500, maxDelayMs: 10_000 };
  if (retry === undefined || retry === false) return defaults;
  if (typeof retry === 'number') return { ...defaults, retries: retry };
  return { ...defaults, retries: 2, ...retry };
}

export async function send(
  config: HttpConfig,
  url: string,
  options: SendOptions,
): Promise<HttpResponse> {
  const { retries } = config.retry;
  const userSignal = options.signal;

  for (let attempt = 0; ; attempt++) {
    userSignal?.throwIfAborted();
    const canRetry = options.retryable && attempt < retries;
    const timeoutMs = options.timeoutMs ?? config.timeoutMs;
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = userSignal ? AbortSignal.any([userSignal, timeout]) : timeout;

    config.hooks.onRequest?.({
      method: options.method,
      url,
      headers: options.headers,
      body: options.body,
      attempt,
    });
    const started = Date.now();

    let response: Response;
    let text: string;
    try {
      const init: RequestInit = { method: options.method, headers: options.headers, signal };
      if (options.body !== undefined) init.body = options.body;
      response = await config.fetch(url, init);
      text = await response.text();
    } catch (error) {
      if (userSignal?.aborted) throw userSignal.reason;
      if (isHeadersOverflow(error)) {
        throw new YTMusicServerError(
          HEADERS_OVERFLOW_MESSAGE,
          { url: stripQuery(url) },
          { cause: error },
        );
      }
      const timedOut = timeout.aborted;
      const message = timedOut
        ? `Request timed out after ${timeoutMs}ms`
        : `Network error: ${(error as Error)?.message ?? String(error)}`;
      if (canRetry) {
        await sleep(backoff(config.retry, attempt), userSignal);
        continue;
      }
      throw new YTMusicServerError(message, { url: stripQuery(url) }, { cause: error });
    }

    config.hooks.onResponse?.({
      method: options.method,
      url,
      status: response.status,
      durationMs: Date.now() - started,
      attempt,
      text,
    });

    if (canRetry && RETRYABLE_STATUS.has(response.status)) {
      const delay =
        retryAfterMs(response.headers.get('retry-after')) ?? backoff(config.retry, attempt);
      await sleep(Math.min(delay, config.retry.maxDelayMs), userSignal);
      continue;
    }

    return {
      status: response.status,
      statusText: response.statusText,
      ok: response.ok,
      headers: response.headers,
      url,
      text,
    };
  }
}

export function parseJsonResponse(response: HttpResponse): any {
  let data: any;
  let parsed = false;
  try {
    data = response.text === '' ? {} : JSON.parse(response.text);
    parsed = true;
  } catch {}

  if (!response.ok) {
    const error = parsed ? data?.error : undefined;
    let message = `Server returned HTTP ${response.status}${response.statusText ? `: ${response.statusText}` : ''}.`;
    if (typeof error?.message === 'string') message += ` ${error.message}`;
    throw new YTMusicServerError(message, {
      status: response.status,
      statusText: response.statusText,
      reason: typeof error?.status === 'string' ? error.status : undefined,
      body: parsed ? data : truncate(response.text),
      url: stripQuery(response.url),
    });
  }

  if (!parsed) {
    throw new YTMusicServerError('Server returned a response that is not valid JSON.', {
      status: response.status,
      body: truncate(response.text),
      url: stripQuery(response.url),
    });
  }
  return data;
}

function backoff(retry: Required<RetryOptions>, attempt: number): number {
  const cap = Math.min(retry.maxDelayMs, retry.minDelayMs * 2 ** attempt);
  return Math.round(Math.random() * cap);
}

export function retryAfterMs(value: string | null, now: number = Date.now()): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const date = Date.parse(trimmed);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal!.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

export function stripQuery(url: string): string {
  const index = url.indexOf('?');
  return index === -1 ? url : url.slice(0, index);
}

function truncate(text: string, max = 1000): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}
