/** Browser (cookie) authentication. Port of ytmusicapi/auth/browser.py and helpers.py. */
import { YTMusicUserError } from '../errors.ts';

/** Cookie names that carry the SAPISID, in order of preference. */
const SAPISID_COOKIES = ['__Secure-3PAPISID', 'SAPISID', '__Secure-1PAPISID'];

/** Splits a `cookie` header into name/value pairs. The first occurrence of a name wins. */
export function parseCookie(rawCookie: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  for (const part of rawCookie.replace(/"/g, '').split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const name = part.slice(0, index).trim();
    if (name && !(name in cookies)) cookies[name] = part.slice(index + 1).trim();
  }
  return cookies;
}

/**
 * The SAPISID value used for the authorization hash. Upstream only reads `__Secure-3PAPISID`;
 * `SAPISID` and `__Secure-1PAPISID` hold the same value and are used as fallbacks.
 */
export function sapisidFromCookie(rawCookie: string): string {
  const cookies = parseCookie(rawCookie);
  for (const name of SAPISID_COOKIES) {
    const value = cookies[name];
    if (value) return value;
  }
  throw new YTMusicUserError('Your cookie is missing the required value __Secure-3PAPISID');
}

async function sha1Hex(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The `SAPISIDHASH` authorization value for the current time.
 * @param auth SAPISID and origin, separated by a space
 */
export async function getAuthorization(auth: string, now: number = Date.now()): Promise<string> {
  const timestamp = String(Math.floor(now / 1000));
  return `SAPISIDHASH ${timestamp}_${await sha1Hex(`${timestamp} ${auth}`)}`;
}
