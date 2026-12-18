import type { AuthType } from '../context.ts';
import { YTMusicUserError } from '../errors.ts';

export type AuthInput = string | Record<string, unknown>;

export interface ParsedAuth {
  type: Exclude<AuthType, 'unauthorized'>;
  headers: Record<string, string>;
}

const DROPPED_HEADERS = new Set([
  'host',
  'content-length',
  'content-encoding',
  'accept-encoding',
  'connection',
]);

export function encodeHeaderValue(value: string): string {
  // eslint-disable-next-line no-control-regex
  return value.replace(/[^\x20-\x7e\t\n\r\x0b\x0c]/gu, (char) => encodeURIComponent(char));
}

export function parseAuth(auth: AuthInput): ParsedAuth {
  let input: Record<string, unknown>;
  if (typeof auth === 'string') {
    if (!auth.trim().startsWith('{')) {
      throw new YTMusicUserError(
        'Invalid auth JSON string provided. To read an auth file, use `await YTMusic.fromAuthFile(path)`.',
      );
    }
    try {
      input = JSON.parse(auth);
    } catch (error) {
      throw new YTMusicUserError(`Invalid auth JSON string provided: ${(error as Error).message}`, {
        cause: error,
      });
    }
  } else {
    input = auth;
  }
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new YTMusicUserError(
      'Invalid auth provided: expected an object of browser request headers.',
    );
  }

  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    const name = key.toLowerCase();
    if (typeof value !== 'string' || DROPPED_HEADERS.has(name)) continue;
    headers[name] = encodeHeaderValue(value);
  }
  return { type: determineAuthType(headers), headers };
}

export function determineAuthType(headers: Record<string, string>): ParsedAuth['type'] {
  if (headers.cookie) return 'browser';
  throw new YTMusicUserError(
    'Could not determine the auth type: browser request headers with a `cookie` are required. ' +
      'Hominem harvests them from Chrome into auth.json (see `hominem ytm reauth`).',
  );
}
