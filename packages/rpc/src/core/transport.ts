import type { AppType } from '@hominem/api/types';
import { hc } from 'hono/client';

import { createCustomFetch, type ClientConfig, type HonoClient } from './api-client';

export interface TransportOptions extends Omit<ClientConfig, 'throwOnError'> {
  fetchImpl?: typeof fetch;
}

export function createTransportClient({ fetchImpl, ...config }: TransportOptions): HonoClient {
  const request =
    fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  return hc<AppType>(config.baseUrl, {
    fetch: createCustomFetch({ ...config, throwOnError: false }, request),
  });
}

export function transportUrl(baseUrl: string, path: string): string {
  return baseUrl ? new URL(path, baseUrl).toString() : path;
}

export async function responseErrorMessage(
  response: { status: number; json: () => Promise<unknown> },
  fallback: string,
): Promise<string> {
  const body = await response.json().catch(() => null);
  if (body && typeof body === 'object' && 'message' in body) {
    const message = body.message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return `${fallback} (${response.status})`;
}
