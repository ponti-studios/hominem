/** youtube-music harvest: Chrome cookie decryption + chmod-600 auth file. */
import { strict as assert } from 'node:assert';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fstatSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { afterEach, beforeEach, test } from 'vitest';

import {
  buildAuthHeaders,
  decryptCookieValue,
  harvestChromeCookies,
  readCookieFile,
} from './harvest.ts';

const KEY = randomBytes(16);
const IV = Buffer.alloc(16, ' ');

/** Encrypts like Chrome: v10 prefix, 32-byte host hash, AES-128-CBC, PKCS7. */
const chromeEncrypt = (value: string, key = KEY): Buffer => {
  const cipher = createCipheriv('aes-128-cbc', key, IV);
  const plain = Buffer.concat([randomBytes(32), Buffer.from(value)]);
  return Buffer.concat([Buffer.from('v10'), cipher.update(plain), cipher.final()]);
};

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ytm-harvest-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

test('harvest: decrypts a v10 cookie and strips the 32-byte host hash', () => {
  assert.equal(decryptCookieValue(chromeEncrypt('sapisid-value'), KEY), 'sapisid-value');
});

test('harvest: passes through a plaintext value', () => {
  assert.equal(decryptCookieValue(Buffer.from('plain-value'), KEY), 'plain-value');
});

test('harvest: readCookieFile reads only YouTube-domain rows from a Chrome Cookies DB', () => {
  const path = join(dir, 'Cookies');
  const db = new DatabaseSync(path);
  db.exec('CREATE TABLE cookies (host_key TEXT, name TEXT, value TEXT, encrypted_value BLOB)');
  const insert = db.prepare('INSERT INTO cookies VALUES (?, ?, ?, ?)');
  insert.run('.youtube.com', '__Secure-3PAPISID', '', chromeEncrypt('sap'));
  insert.run('.youtube.com', 'SID', 'youtube-sid', '');
  // other Google domains belong to whichever account is primary there, not the YouTube account
  insert.run('.google.com', 'SID', 'google-sid', '');
  insert.run('.example.com', 'OTHER', 'other', '');
  insert.run('evilyoutube.com', 'LOOKALIKE', 'nope', '');
  db.close();

  assert.deepEqual(readCookieFile(path, KEY), { '__Secure-3PAPISID': 'sap', SID: 'youtube-sid' });
});

test('harvest: writes an atomic chmod-600 headers file and returns the cookie count', () => {
  const authPath = join(dir, 'nested', 'auth.json');
  const cookies = { '__Secure-3PAPISID': 'sap', SID: 'sid', HSID: 'hsid' };
  const count = harvestChromeCookies({
    authPath,
    readKey: () => KEY,
    readCookies: () => cookies,
    candidates: ['/fake/Cookies'],
    writeStderr: () => {},
  });

  assert.equal(count, 3);
  assert.equal(existsSync(`${authPath}.tmp`), false);
  // One handle for the mode check and the read, so they describe the same file.
  const handle = openSync(authPath, 'r');
  try {
    assert.equal(fstatSync(handle).mode & 0o777, 0o600);
    const written = JSON.parse(readFileSync(handle, 'utf8'));
    assert.equal(written.cookie, '__Secure-3PAPISID=sap; SID=sid; HSID=hsid');
    assert.match(written.authorization, /^SAPISIDHASH \d+_[0-9a-f]{40}$/);
    assert.equal(written['user-agent'].includes('Chrome'), true);
  } finally {
    closeSync(handle);
  }
});

test('harvest: fails with the attempt log when no profile has __Secure-3PAPISID', () => {
  assert.throws(
    () =>
      harvestChromeCookies({
        authPath: join(dir, 'auth.json'),
        readKey: () => KEY,
        readCookies: () => ({ SID: 'only' }),
        candidates: ['/a/Cookies', '/b/Cookies'],
        writeStderr: () => {},
      }),
    /cookie harvest failed \| cookie-file candidates: \/a\/Cookies, \/b\/Cookies \| \/a\/Cookies: 1 cookies/,
  );
  assert.equal(existsSync(join(dir, 'auth.json')), false);
});

test('harvest: a Keychain failure is named and leaks no secret', () => {
  assert.throws(
    () =>
      harvestChromeCookies({
        authPath: join(dir, 'auth.json'),
        readKey: () => {
          throw new Error('The user name or passphrase you entered is not correct.');
        },
        candidates: [],
      }),
    /chrome safe storage: The user name or passphrase/,
  );
});

test('harvest: buildAuthHeaders synthesizes SAPISIDHASH from __Secure-3PAPISID', () => {
  const headers = buildAuthHeaders({ '__Secure-3PAPISID': 'sap' }, 1_700_000_000);
  const hash = createHash('sha1').update('1700000000 sap https://music.youtube.com').digest('hex');
  assert.equal(headers.authorization, `SAPISIDHASH 1700000000_${hash}`);
});
