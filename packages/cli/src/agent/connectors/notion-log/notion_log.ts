#!/usr/bin/env node
import { spawnSync } from 'node:child_process';

import { asRecord } from '../../guards.ts';
import { logEvent } from '../../log/agent_log.ts';

const CONNECTOR = 'notion';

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

function extractError(inner: unknown): [number | null, unknown] {
  const rec = asRecord(inner);
  if (!rec) return [null, null];
  if ('error' in rec) {
    return [
      typeof rec['status'] === 'number' ? rec['status'] : null,
      { error: rec['error'], message: rec['message'], requestId: rec['requestId'] },
    ];
  }
  if ('status' in rec && ('code' in rec || rec['name'] === 'APIResponseError')) {
    let message = rec['message'];
    let requestId = rec['request_id'];
    const body = rec['body'];
    if (typeof body === 'string') {
      const b = asRecord(parseJson(body));
      if (b) {
        message = message ?? b['message'];
        requestId = requestId ?? b['request_id'];
      }
    }
    return [
      typeof rec['status'] === 'number' ? rec['status'] : null,
      { error: rec['code'] ?? rec['name'], message, requestId },
    ];
  }
  return [null, null];
}

export function main(argv = process.argv.slice(2)): number {
  const real = process.env.NOTION_CLI;
  if (!real) {
    process.stderr.write(
      'notion_log: NOTION_CLI is not set — point it at the Notion CLI binary.\n',
    );
    return 2;
  }

  const tsReq = now();
  const start = performance.now();
  const proc = spawnSync(real, argv, { encoding: 'utf-8' });
  const durationMs = Math.round(performance.now() - start);
  const tsRes = now();

  const stdout = proc.stdout ?? '';
  const stderr = proc.stderr ?? '';

  let tool: string | null = null;
  let arguments_: unknown = null;
  const nameIdx = argv.indexOf('--name');
  if (nameIdx >= 0 && nameIdx + 1 < argv.length) tool = argv[nameIdx + 1]!;
  const argsIdx = argv.indexOf('--arguments-json');
  if (argsIdx >= 0 && argsIdx + 1 < argv.length) {
    arguments_ = parseJson(argv[argsIdx + 1]!);
  }

  const body = parseJson(stdout);
  const bodyRecord = asRecord(body);
  const result = asRecord(bodyRecord?.['result']);

  const ok = bodyRecord ? bodyRecord['ok'] : null;
  const isError = result ? result['isError'] : null;

  let error: unknown = null;
  let httpStatus: number | null = null;
  const containers: Record<string, unknown>[] = [];
  if (result) containers.push(result);
  if (bodyRecord) containers.push(bodyRecord);
  outer: for (const container of containers) {
    const content = container['content'];
    if (!Array.isArray(content)) continue;
    for (const item of content) {
      const text = asRecord(item)?.['text'];
      if (typeof text !== 'string' || !text) continue;
      const inner = parseJson(text);
      const [statusFound, errorFound] = extractError(inner);
      if (errorFound !== null) {
        httpStatus = statusFound;
        error = errorFound;
        break outer;
      }
    }
  }

  if (httpStatus === null && ok === true && !isError) httpStatus = 200;
  if (error === null && isError) error = { error: 'isError', message: null, requestId: null };
  if (error === null && proc.status !== 0) {
    error = { error: 'cli_exit_nonzero', message: stderr.slice(0, 500), requestId: null };
  }

  logEvent(CONNECTOR, argv, {
    tsRequest: tsReq.iso,
    tsRequestMs: tsReq.ms,
    tsResponse: tsRes.iso,
    tsResponseMs: tsRes.ms,
    durationMs,
    service: tool ?? undefined,
    params: { tool, arguments: arguments_ },
    response: body,
    httpStatus: httpStatus ?? undefined,
    ok: typeof ok === 'boolean' ? ok : undefined,
    isError: Boolean(isError),
    error,
    exitCode: proc.status ?? undefined,
    stderr: stderr || undefined,
  });

  process.stdout.write(stdout);
  process.stderr.write(stderr);
  return proc.status ?? 1;
}
