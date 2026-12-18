import type { HttpResponse, RequestBody } from './http.ts';
import type { Translator } from './i18n/index.ts';
import type { JsonObject } from './types/json.ts';

export interface ClientInfo {
  clientName: string;
  clientVersion: string;
}

export const MOBILE_CLIENT: ClientInfo = { clientName: 'ANDROID_MUSIC', clientVersion: '7.21.50' };

export type AuthType = 'unauthorized' | 'browser';

export interface ContextOptions {
  language: string;
  location?: string | undefined;
  user?: string | undefined;
  client?: ClientInfo | undefined;
}

export function webClientVersion(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `1.${y}${m}${d}.01.00`;
}

export function buildContext(
  options: ContextOptions,
  now: Date = new Date(),
): { context: JsonObject } {
  const client: JsonObject = {
    clientName: 'WEB_REMIX',
    clientVersion: webClientVersion(now),
    ...options.client,
    hl: options.language,
  };
  if (options.location) client.gl = options.location;

  const user: JsonObject = {};
  if (options.user) user.onBehalfOfUser = options.user;

  return { context: { client, user } };
}

export interface RequestOptions {
  additionalParams?: string;
  signal?: AbortSignal;
  client?: ClientInfo;
  retry?: boolean;
}

export interface GetRequestOptions {
  params?: Record<string, string | number | boolean> | undefined;
  signal?: AbortSignal | undefined;
  retry?: boolean | undefined;
}

export interface RawRequestOptions {
  method: 'GET' | 'POST';
  headers?: Record<string, string | null>;
  body?: RequestBody;
  signal?: AbortSignal | undefined;
  retry?: boolean;
  timeoutMs?: number | undefined;
}

export interface ClientContext {
  readonly language: string;
  readonly authType: AuthType;
  readonly t: Translator;
  sendRequest(endpoint: string, body?: JsonObject, options?: RequestOptions): Promise<any>;
  sendGetRequest(url: string, options?: GetRequestOptions): Promise<HttpResponse>;
  sendRawRequest(url: string, options: RawRequestOptions): Promise<HttpResponse>;
  authHeader(name: string): string | null;
  checkAuth(): void;
  memo<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T>;
}

export interface CallOptions {
  signal?: AbortSignal;
}

export interface LimitOptions extends CallOptions {
  limit?: number | null;
}
