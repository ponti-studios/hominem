import type { AppType } from '@hominem/api/types';
import { hc } from 'hono/client';

export interface ClientConfig {
  baseUrl: string;
  request?: Request;
  getHeaders?: () => HeadersInit | Promise<HeadersInit>;
  onError?: (error: Error) => void;
  throwOnError?: boolean;
  /** Overall request timeout. Off by default (client calls like AI generation can run long); the server client sets one. Override per call with `init.timeoutMs`. */
  timeoutMs?: number;
}

export type ApiFetchInit = RequestInit & { timeoutMs?: number };
export type ApiFetch = (input: RequestInfo | URL, init?: ApiFetchInit) => Promise<Response>;
type FetchImplementation = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function createRequestSignal(existing: AbortSignal | null | undefined, timeoutMs?: number) {
  const controller = new AbortController();
  let timedOut = false;

  const onAbort = () => controller.abort(existing?.reason);
  if (existing?.aborted) {
    controller.abort(existing.reason);
  } else {
    existing?.addEventListener('abort', onAbort, { once: true });
  }

  const timer =
    timeoutMs === undefined
      ? undefined
      : setTimeout(() => {
          timedOut = true;
          controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
        }, timeoutMs);

  return {
    signal: controller.signal,
    didTimeOut: () => timedOut,
    cleanup: () => {
      if (timer) clearTimeout(timer);
      existing?.removeEventListener('abort', onAbort);
    },
  };
}

// The API answers errors as JSON with a sentence in `message`. People read errors, so that
// sentence is what gets shown, not the whole envelope.
function apiReason(body: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed === 'object' && parsed !== null && 'message' in parsed) {
      if (typeof parsed.message === 'string' && parsed.message) return parsed.message;
    }
  } catch {
    // Not JSON: whatever answered wasn't the API.
  }
  return undefined;
}

export function createCustomFetch(
  config: ClientConfig,
  fetchImpl: FetchImplementation = fetch,
  dispatcher?: unknown,
): ApiFetch {
  const defaultTimeoutMs = config.timeoutMs;

  return async (input, init) => {
    const headers = new Headers(init?.headers);
    const cookie = config.request?.headers.get('cookie');
    const origin = config.request?.headers.get('origin');
    const referer = config.request?.headers.get('referer');
    const extraHeaders = await config.getHeaders?.();

    if (cookie) headers.set('cookie', cookie);
    if (origin) headers.set('origin', origin);
    if (referer && !origin) headers.set('referer', referer);
    if (extraHeaders) {
      for (const [key, value] of new Headers(extraHeaders)) headers.set(key, value);
    }

    // Ensure Content-Length is set for request bodies. Some server-side HTTP
    // clients (e.g. undici with a dispatcher) do not set it automatically,
    // which causes the API's body parser to fail with a 500.
    if (init?.body && typeof init.body === 'string' && !headers.has('content-length')) {
      headers.set('content-length', String(new TextEncoder().encode(init.body).length));
    }

    const timeoutMs = init?.timeoutMs ?? defaultTimeoutMs;
    const requestSignal = createRequestSignal(init?.signal, timeoutMs);
    const requestInit = {
      ...init,
      headers,
      credentials: config.request ? 'omit' : 'include',
      signal: requestSignal.signal,
      ...(dispatcher ? { dispatcher } : {}),
    } as RequestInit;

    try {
      const response = await fetchImpl(input, requestInit);

      if (config.throwOnError !== false && !response.ok) {
        const errorText = await response.text().catch(() => '');
        const reason = apiReason(errorText);
        const message = reason || errorText || `Request failed with status ${response.status}`;
        const error = Object.assign(new Error(message), { status: response.status, reason });
        throw error;
      }

      return response;
    } catch (error: unknown) {
      if (requestSignal.didTimeOut()) {
        const timeoutError = new Error(`Request timed out after ${timeoutMs}ms`);
        config.onError?.(timeoutError);
        throw timeoutError;
      }
      if (config.onError && error instanceof Error) {
        config.onError(error);
      }
      throw error;
    } finally {
      requestSignal.cleanup();
    }
  };
}

export const customFetch = (config: ClientConfig): ApiFetch => createCustomFetch(config);

export type HonoClient = ReturnType<typeof hc<AppType>>;

export function createApiClient(config: ClientConfig): HonoClient {
  return hc<AppType>(config.baseUrl, { fetch: customFetch(config) });
}
