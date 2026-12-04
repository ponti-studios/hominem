/**
 * Chrome cookie harvest: the only auth path for `hominem ytm`.
 *
 * Reads this Mac's Chrome Cookies database, decrypts the session cookies with
 * the "Chrome Safe Storage" Keychain key, and atomically writes a chmod-600
 * headers file for @hominem/youtube-music. Same behaviour as the Python
 * toolkit's `harvest_cookies()`, without browser_cookie3 or a venv.
 *
 * The first run may show a macOS Keychain prompt for "Chrome Safe Storage"
 * (one-time "Always Allow"). Cookie values never reach stdout, stderr, the
 * audit log, or error strings — only counts and file paths do.
 */
import { execFileSync } from 'node:child_process';
import { createDecipheriv, createHash, pbkdf2Sync } from 'node:crypto';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { harvestFailureMessage } from './ops.ts';

export const AUTH_PATH = join(homedir(), '.hominem', 'youtube-music-auth.json');
const CHROME_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const ORIGIN = 'https://music.youtube.com';
/** Chrome's macOS cookie key: PBKDF2-HMAC-SHA1(password, "saltysalt", 1003, 16). */
const SAFE_STORAGE_SALT = 'saltysalt';
const SAFE_STORAGE_ITERATIONS = 1003;
/** AES-128-CBC IV is 16 spaces. */
const COOKIE_IV = Buffer.alloc(16, ' ');

export type CookiePairs = Record<string, string>;

export const buildAuthHeaders = (
  pairs: CookiePairs,
  ts = Math.floor(Date.now() / 1000),
): Record<string, string> => {
  const sapisid = pairs['__Secure-3PAPISID'] ?? '';
  const sapHash = createHash('sha1').update(`${ts} ${sapisid} ${ORIGIN}`).digest('hex');
  return {
    authorization: `SAPISIDHASH ${ts}_${sapHash}`,
    cookie: Object.entries(pairs)
      .map(([k, v]) => `${k}=${v}`)
      .join('; '),
    'user-agent': CHROME_UA,
    'x-goog-authuser': '0',
    origin: ORIGIN,
    referer: `${ORIGIN}/`,
    accept: '*/*',
    'accept-language': 'en-GB,en;q=0.9',
  };
};

/** The Chrome Safe Storage password from the login Keychain, via the `security` CLI. */
const readSafeStorageKey = (): Buffer => {
  const password = execFileSync(
    '/usr/bin/security',
    ['find-generic-password', '-w', '-s', 'Chrome Safe Storage', '-a', 'Chrome'],
    {
      encoding: 'utf8',
      timeout: 15_000,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  ).trim();
  if (!password) throw new Error('Chrome Safe Storage key is empty');
  return pbkdf2Sync(password, SAFE_STORAGE_SALT, SAFE_STORAGE_ITERATIONS, 16, 'sha1');
};

const isPrintable = (value: Buffer): boolean =>
  value.length > 0 && value.every((byte) => byte >= 0x20 && byte <= 0x7e);

/**
 * Decrypts one Chrome cookie value. Chrome prefixes `v10` and, since v80,
 * prepends a 32-byte SHA-256 host hash to the plaintext.
 */
export const decryptCookieValue = (encrypted: Uint8Array, key: Buffer): string => {
  const buffer = Buffer.from(encrypted);
  if (buffer.subarray(0, 3).toString() !== 'v10') return buffer.toString('utf8');
  const decipher = createDecipheriv('aes-128-cbc', key, COOKIE_IV);
  const plain = Buffer.concat([decipher.update(buffer.subarray(3)), decipher.final()]);
  const withoutHostHash = plain.subarray(32);
  return (isPrintable(withoutHostHash) ? withoutHostHash : plain).toString('utf8');
};

const listDirs = (base: string): string[] => {
  try {
    return readdirSync(base, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
};

/** Chrome Cookies DBs, freshest first (the profile in active use wins). */
const cookieFileCandidates = (home = homedir()): string[] => {
  const base = join(home, 'Library/Application Support/Google/Chrome');
  const candidates = listDirs(base).flatMap((dir) => [
    join(base, dir, 'Cookies'),
    join(base, dir, 'Network/Cookies'),
  ]);
  return candidates
    .filter((path) => existsSync(path))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
};

/**
 * Decrypted cookies for the YouTube domain from one Chrome Cookies DB.
 *
 * Only `*.youtube.com` rows: Chrome's `.google.com` cookies can belong to a
 * different Google account, and a mixed jar reads the library fine but every
 * write returns 401 (found live 2026-11-28).
 */
const isYouTubeHost = (host: string): boolean =>
  host === 'youtube.com' || host.endsWith('.youtube.com');

export const readCookieFile = (path: string, key: Buffer): CookiePairs => {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const rows = db
      .prepare('SELECT host_key, name, value, encrypted_value FROM cookies')
      .all()
      .map((row) => ({
        host_key: String(row['host_key']),
        name: String(row['name']),
        value: String(row['value'] ?? ''),
        encrypted_value:
          row['encrypted_value'] instanceof Uint8Array ? row['encrypted_value'] : null,
      }));
    const pairs: CookiePairs = {};
    for (const row of rows) {
      if (!isYouTubeHost(row.host_key)) continue;
      if (row.value) pairs[row.name] = row.value;
      else if (row.encrypted_value?.length) {
        try {
          const value = decryptCookieValue(row.encrypted_value, key);
          if (value) pairs[row.name] = value;
        } catch {
          // a single undecryptable cookie must not fail the harvest
        }
      }
    }
    return pairs;
  } finally {
    db.close();
  }
};

export interface HarvestOptions {
  authPath?: string;
  home?: string;
  candidates?: string[];
  readKey?: () => Buffer;
  readCookies?: (path: string, key: Buffer) => CookiePairs;
  writeStderr?: (text: string) => void;
}

/** Harvests Chrome's YouTube/Google cookies into the auth file; returns the cookie count. */
export function harvestChromeCookies(options: HarvestOptions = {}): number {
  const authPath = options.authPath ?? AUTH_PATH;
  const readCookies = options.readCookies ?? readCookieFile;
  const writeStderr = options.writeStderr ?? ((text: string) => process.stderr.write(text));
  const attempts: string[] = [];

  let key: Buffer;
  try {
    key = (options.readKey ?? readSafeStorageKey)();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(harvestFailureMessage([...attempts, `chrome safe storage: ${message}`]));
  }

  const candidates = options.candidates ?? cookieFileCandidates(options.home);
  attempts.push(`cookie-file candidates: ${candidates.join(', ') || 'none'}`);
  let pairs: CookiePairs | null = null;
  for (const path of candidates) {
    try {
      const found = readCookies(path, key);
      attempts.push(`${path}: ${Object.keys(found).length} cookies`);
      if ('__Secure-3PAPISID' in found) {
        pairs = found;
        writeStderr(`harvest source: ${path}\n`);
        break;
      }
    } catch (error) {
      attempts.push(
        `${path}: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`,
      );
    }
  }
  if (!pairs) throw new Error(harvestFailureMessage(attempts));

  const tmp = `${authPath}.tmp`;
  mkdirSync(dirname(authPath), { recursive: true, mode: 0o700 });
  writeFileSync(tmp, JSON.stringify(buildAuthHeaders(pairs)), { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, authPath);
  return Object.keys(pairs).length;
}
