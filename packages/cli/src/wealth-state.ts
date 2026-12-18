import { createHash } from 'node:crypto';
import { access, rename } from 'node:fs/promises';
import { join } from 'node:path';

import { DEFAULT_API_URL, hominemSubject, type HominemToken } from './hominem-auth.js';

const FILES = [
  { name: 'sync', unkeyed: 'hominem_sync_state.json' },
  { name: 'pending_unmapped', unkeyed: 'pending_unmapped.json' },
  { name: 'morning_brief_bills', unkeyed: 'morning_brief_bills.json' },
] as const;

function hash(apiUrl: string, id: string): string {
  return createHash('sha256').update(`${apiUrl}\0${id}`).digest('hex');
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
    throw error;
  }
}

export async function accountKey(dir: string, token: HominemToken): Promise<string> {
  const key = hash(token.api_url, hominemSubject(token.access_token));
  const clientKey = hash(token.api_url, token.client_id);
  for (const { name, unkeyed } of FILES) {
    const target = join(dir, `${name}-${key}.json`);
    if (await exists(target)) continue;
    const older = [`${name}-${clientKey}.json`];
    if (token.api_url === DEFAULT_API_URL) older.push(unkeyed);
    for (const file of older) {
      const source = join(dir, file);
      if (!(await exists(source))) continue;
      await rename(source, target);
      process.stderr.write(`hominem wealth: picked up ${file} for your account.\n`);
      break;
    }
  }
  return key;
}
