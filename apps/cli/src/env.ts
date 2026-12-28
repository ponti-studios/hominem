import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { writeFileAtomic } from './files.ts';
import { HOMINEM_HOME } from './paths.ts';

export function envFilePath(): string {
  return process.env.HOMINEM_AGENT_ENV_FILE ?? join(HOMINEM_HOME, 'env');
}

function expand(value: string): string {
  const withoutTilde = value.startsWith('~/') ? join(homedir(), value.slice(2)) : value;
  return withoutTilde.replace(
    /\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$([A-Za-z_][A-Za-z0-9_]*)/g,
    (match, braced, bare) => {
      const name = braced ?? bare;
      return process.env[name] ?? match;
    },
  );
}

export function loadEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq <= 0) continue;
    const rawKey = t.slice(0, eq).trim();
    const key = rawKey.startsWith('export ') ? rawKey.slice(7).trim() : rawKey;
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let val = t.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = expand(val);
  }
  return out;
}

export function applyEnvDefaults(file = envFilePath()): void {
  for (const [k, v] of Object.entries(loadEnvFile(file))) {
    if (process.env[k] === undefined) process.env[k] = v;
  }
}

export async function saveEnvValue(key: string, value: string, file = envFilePath()) {
  const existing = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const assignment = new RegExp(`^\\s*(export\\s+)?${key}\\s*=`);
  const kept = existing.split('\n').filter((line) => !assignment.test(line));
  while (kept.at(-1) === '') kept.pop();
  await writeFileAtomic(file, `${[...kept, `${key}=${value}`].join('\n')}\n`);
}

class MissingEnvError extends Error {
  constructor(name: string) {
    super(
      `${name} is not set (checked process env and ${envFilePath()}) — ` +
        `set it in the environment or the machine .env`,
    );
    this.name = 'MissingEnvError';
  }
}

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new MissingEnvError(name);
  return v;
}

export function envOr(name: string, fallback: string): string {
  return process.env[name] ?? fallback;
}
