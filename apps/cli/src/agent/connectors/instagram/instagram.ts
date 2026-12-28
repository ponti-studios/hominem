#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

import { asRecord } from '../../guards.ts';
import { logEvent } from '../../log/agent_log.ts';

const CONNECTOR = 'instagram';

function now(): { iso: string; ms: number } {
  const t = Date.now();
  return { iso: new Date(t).toISOString(), ms: t };
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

export function main(argv = process.argv.slice(2)): number {
  const real = process.env.IG_CLI;
  if (!real) {
    process.stderr.write(
      'instagram: IG_CLI is not set — point it at the Instagram CLI (the ~/ig-tools shim).\n',
    );
    return 2;
  }

  const cmd = argv[0] ?? 'other';
  const cleanArgs = argv.slice(1);

  const tsReq = now();
  const start = performance.now();
  const proc = spawnSync(real, argv, { encoding: 'utf-8' });
  const durationMs = Math.round(performance.now() - start);
  const tsRes = now();

  const stdout = proc.stdout ?? '';
  const stderr = proc.stderr ?? '';
  const body = parseJson(stdout);

  let isError = false;
  let error: unknown = null;
  if (proc.status !== 0) {
    isError = true;
    error = {
      error: 'cli_exit_nonzero',
      message: (stderr || (typeof body === 'string' ? body : '')).slice(0, 500),
      requestId: null,
    };
  } else if (asRecord(body)?.['ok'] === false) {
    isError = true;
    error = {
      error: 'cli_error_payload',
      message: asRecord(body)?.['error'],
      requestId: null,
    };
  }

  const ok = proc.status === 0 && !isError;
  logEvent(CONNECTOR, argv, {
    tsRequest: tsReq.iso,
    tsRequestMs: tsReq.ms,
    tsResponse: tsRes.iso,
    tsResponseMs: tsRes.ms,
    durationMs,
    service: cmd,
    params: cleanArgs,
    response: body,
    httpStatus: ok ? 200 : undefined,
    ok,
    isError,
    error: error ?? undefined,
    exitCode: proc.status ?? undefined,
    stderr: stderr || undefined,
  });

  process.stdout.write(stdout);
  process.stderr.write(stderr);
  return proc.status ?? 1;
}
