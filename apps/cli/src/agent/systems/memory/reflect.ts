#!/usr/bin/env node
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';

import { asRecord, errorText, optionalString, records } from '../../guards.ts';
import { finishRun, logEvent, logRun } from '../../log/agent_log.ts';

const KINDS = new Set([
  'fact',
  'preference',
  'routine',
  'decision',
  'interest',
  'relationship',
  'reference',
  'anti_pattern',
  'observation',
]);

const NEAR_DICE = 0.5;
const RECENT_WINDOW = 200;
const CALL_TIMEOUT_MS = 30_000;

interface Fact {
  content: string;
  kind: string;
  sessionId: string | undefined;
}

interface SemeMemory {
  id: string;
  kind: string;
  value_text: string;
  confidence: number;
  observed_at: string;
}

interface McpCallResult {
  ok: boolean;
  result: unknown;
  error: { error: unknown; message: string } | null;
}

type Outcome =
  | { status: 'saved'; turnId: string; verified: boolean; note?: string }
  | { status: 'would-save' }
  | { status: 'already'; memory: SemeMemory }
  | { status: 'conflict'; kept: SemeMemory }
  | { status: 'failed'; message: string };

function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenSet(s: string): Set<string> {
  return new Set(normalizeText(s).split(' ').filter(Boolean));
}

function dice(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return (2 * inter) / (a.size + b.size);
}

function sanitizeQuery(s: string): string {
  return s
    .replace(/[?*"()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slice(s: string, n = 60): string {
  return s.length > n ? `${s.slice(0, n)}…` : s;
}

type JsonRpcResponse = Record<string, unknown>;

interface PendingCall {
  resolve: (r: JsonRpcResponse) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

class SemeMcp {
  private proc: ChildProcessWithoutNullStreams;
  private nextId = 1;
  private pending = new Map<number, PendingCall>();
  private dead: string | null = null;

  constructor(command: string) {
    const parts = command.trim().split(/\s+/);
    if (parts.length === 0 || !parts[0]) {
      throw new Error(
        'SEME_MCP_CMD is empty — give the full command, e.g. "node /path/to/mcp-server.js"',
      );
    }
    this.proc = spawn(parts[0]!, parts.slice(1), { stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc.stderr.on('data', (d) => process.stderr.write(d));
    this.proc.stdin.on('error', () => {});
    this.proc.on('error', (e) => {
      this.dead = `seme MCP server failed to start: ${e.message}`;
      for (const [, p] of this.pending) {
        clearTimeout(p.timer);
        p.reject(new Error(this.dead));
      }
      this.pending.clear();
    });
    this.proc.on('exit', (code) => {
      this.dead = `seme MCP server exited (code ${code ?? 'signal'})`;
      for (const [, p] of this.pending) {
        clearTimeout(p.timer);
        p.reject(new Error(`${this.dead} while a call was in flight`));
      }
      this.pending.clear();
    });
    const rl = createInterface({ input: this.proc.stdout, crlfDelay: Infinity });
    rl.on('line', (line) => {
      if (!line.trim()) return;
      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch {
        process.stderr.write(`reflect: non-JSON line from seme server: ${slice(line, 120)}\n`);
        return;
      }
      const msg = asRecord(parsed);
      const id = msg?.['id'];
      if (msg && typeof id === 'number') {
        const p = this.pending.get(id);
        if (p) {
          this.pending.delete(id);
          clearTimeout(p.timer);
          p.resolve(msg);
        }
      }
    });
  }

  async initialize(): Promise<void> {
    await this.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'hominem-memory-reflect', version: '1.0.0' },
    });
    this.proc.stdin.write(
      `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`,
    );
  }

  private request(method: string, params: unknown): Promise<JsonRpcResponse> {
    if (this.dead) return Promise.reject(new Error(this.dead));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`seme MCP call timed out after ${CALL_TIMEOUT_MS}ms (${method})`));
      }, CALL_TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timer });
      this.proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
  }

  async call(tool: string, args: Record<string, unknown>): Promise<McpCallResult> {
    let msg: JsonRpcResponse;
    try {
      msg = await this.request('tools/call', { name: tool, arguments: args });
    } catch (e) {
      return {
        ok: false,
        result: null,
        error: { error: 'mcp_call_failed', message: errorText(e) },
      };
    }
    if (msg['error']) {
      const failure = asRecord(msg['error']);
      return {
        ok: false,
        result: null,
        error: { error: failure?.['code'], message: String(failure?.['message']) },
      };
    }
    const result = asRecord(msg['result']);
    const text = records(result?.['content'])
      .filter((c) => c['type'] === 'text')
      .map((c) => optionalString(c['text']) ?? '')
      .join('');
    if (result?.['isError'] === true) {
      return {
        ok: false,
        result: result['content'] ?? null,
        error: { error: 'mcp_tool_error', message: slice(text, 500) },
      };
    }
    try {
      return { ok: true, result: JSON.parse(text), error: null };
    } catch {
      return { ok: true, result: text, error: null };
    }
  }

  close(): void {
    this.proc.stdin.end();
  }
}

async function auditedCall(
  mcp: SemeMcp,
  tool: string,
  args: Record<string, unknown>,
): Promise<{
  call: McpCallResult;
  eventId: number;
}> {
  const tReq = Date.now();
  const call = await mcp.call(tool, args);
  const tRes = Date.now();
  const eventId = logEvent('seme', [tool], {
    tsRequest: new Date(tReq).toISOString(),
    tsRequestMs: tReq,
    tsResponse: new Date(tRes).toISOString(),
    tsResponseMs: tRes,
    durationMs: tRes - tReq,
    service: 'mcp',
    params: args,
    response: call.ok ? call.result : call.result,
    ok: call.ok,
    isError: !call.ok,
    error: call.error
      ? { error: call.error.error, message: call.error.message, requestId: null }
      : null,
  });
  return { call, eventId };
}

function parseMemories(call: McpCallResult): SemeMemory[] {
  if (!call.ok) return [];
  const memories = asRecord(call.result)?.['memories'];
  if (!Array.isArray(memories)) return [];
  return records(memories).flatMap((m) => {
    const id = typeof m['id'] === 'string' ? m['id'] : null;
    const value = typeof m['value_text'] === 'string' ? m['value_text'] : null;
    if (id === null || value === null) return [];
    return [
      {
        id,
        kind: typeof m['kind'] === 'string' ? m['kind'] : '',
        value_text: value,
        confidence: typeof m['confidence'] === 'number' ? m['confidence'] : 0,
        observed_at: typeof m['observed_at'] === 'string' ? m['observed_at'] : '',
      },
    ];
  });
}

function thisRun(fact: Fact, tag: string): SemeMemory {
  return {
    id: `this-run:${tag}`,
    kind: fact.kind,
    value_text: fact.content,
    confidence: 1,
    observed_at: new Date().toISOString(),
  };
}

async function processFact(
  mcp: SemeMcp,
  fact: Fact,
  dryRun: boolean,
  prior: SemeMemory[],
): Promise<{ outcome: Outcome; eventIds: number[] }> {
  const eventIds: number[] = [];
  const recallArgs = { query: sanitizeQuery(fact.content), session_id: fact.sessionId };

  const recall = await auditedCall(mcp, 'seme_recall', recallArgs);
  eventIds.push(recall.eventId);
  if (!recall.call.ok) {
    return {
      outcome: {
        status: 'failed',
        message: `seme_recall: ${recall.call.error?.message ?? 'failed'}`,
      },
      eventIds,
    };
  }
  const memories = parseMemories(recall.call);
  const candidates = [...memories, ...prior];

  const normalized = normalizeText(fact.content);
  const exact = candidates.find((m) => normalizeText(m.value_text) === normalized);
  if (exact) return { outcome: { status: 'already', memory: exact }, eventIds };

  const factTokens = tokenSet(fact.content);
  const near = candidates
    .map((m) => ({ m, d: dice(factTokens, tokenSet(m.value_text)) }))
    .filter((x) => x.d >= NEAR_DICE)
    .sort((a, b) => b.d - a.d)[0];
  if (near) return { outcome: { status: 'conflict', kept: near.m }, eventIds };

  if (dryRun) {
    prior.push(thisRun(fact, '(dry)'));
    return { outcome: { status: 'would-save' }, eventIds };
  }

  const save = await auditedCall(mcp, 'seme_save', {
    content: fact.content,
    kind: fact.kind,
    session_id: fact.sessionId,
  });
  eventIds.push(save.eventId);
  if (!save.call.ok) {
    return {
      outcome: { status: 'failed', message: `seme_save: ${save.call.error?.message ?? 'failed'}` },
      eventIds,
    };
  }
  const turn = optionalString(asRecord(save.call.result)?.['turn_id']) ?? '';
  prior.push(thisRun(fact, turn));

  const verify = await auditedCall(mcp, 'seme_recall', recallArgs);
  eventIds.push(verify.eventId);
  if (!verify.call.ok) {
    return {
      outcome: {
        status: 'saved',
        turnId: turn,
        verified: false,
        note: `read-back recall failed: ${verify.call.error?.message ?? 'failed'}`,
      },
      eventIds,
    };
  }
  const verified = parseMemories(verify.call).some(
    (m) => normalizeText(m.value_text) === normalized,
  );
  return {
    outcome: verified
      ? { status: 'saved', turnId: turn, verified: true }
      : {
          status: 'saved',
          turnId: turn,
          verified: false,
          note: 'read-back recall did not return the fact',
        },
    eventIds,
  };
}

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve('');
      return;
    }
    let data = '';
    process.stdin.setEncoding('utf-8');
    process.stdin.on('data', (c) => (data += c));
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', () => resolve(data));
  });
}

interface ParsedArgs {
  dryRun: boolean;
  session: string;
  help: boolean;
}

function parseArgs(argv: string[]): { args: ParsedArgs; error: string | null } {
  const out: ParsedArgs = {
    dryRun: false,
    session: `reflect-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}`,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--dry-run') out.dryRun = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--session') {
      const v = argv[i + 1];
      if (!v) return { args: out, error: '--session needs a value' };
      out.session = v;
      i++;
    } else return { args: out, error: `unknown argument: ${a}` };
  }
  return { args: out, error: null };
}

const USAGE = `memory-reflect — upsert a session's durable facts to seme.

Usage: cat facts.jsonl | node systems/memory/reflect.ts [--session <id>] [--dry-run]

Each stdin line: {"content": "the fact, verbatim", "kind": "fact", "session_id": "optional"}
Kinds: fact, preference, routine, decision, interest, relationship, reference, anti_pattern, observation.

Dedup gate per fact, over TWO anchors: seme_recall's results plus the recent
window (one seme_list_memories call per run — the newest 200 active memories —
plus facts saved earlier this run). Exact match -> already stored; close
variant -> conflict, flagged, never written; no match -> seme_save verbatim +
a read-back recall. One events row per MCP call; one runs row per routine
run. Never calls seme_correct or seme_forget — nothing destructive has a path
here.

Exit: 0 clean; 1 conflict/failed/unverified facts; 2 usage/config error.`;

function parseFacts(raw: string): { facts: Fact[]; error: string | null } {
  const facts: Fact[] = [];
  const lines = raw.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i]!.trim();
    if (!text) continue;
    let obj: Record<string, unknown>;
    try {
      obj = asRecord(JSON.parse(text)) ?? {};
    } catch {
      return { facts, error: `stdin line ${i + 1}: not JSON — ${slice(text)}` };
    }
    if (typeof obj['content'] !== 'string' || obj['content'].trim() === '') {
      return { facts, error: `stdin line ${i + 1}: "content" must be a non-empty string` };
    }
    let kind = 'fact';
    if (obj['kind'] !== undefined) {
      if (typeof obj['kind'] !== 'string' || !KINDS.has(obj['kind'])) {
        return {
          facts,
          error: `stdin line ${i + 1}: unknown kind ${JSON.stringify(obj['kind'])} — valid: ${[...KINDS].join(', ')}`,
        };
      }
      kind = obj['kind'];
    }
    let sessionId: string | undefined;
    if (obj['session_id'] !== undefined) {
      if (typeof obj['session_id'] !== 'string') {
        return { facts, error: `stdin line ${i + 1}: "session_id" must be a string` };
      }
      sessionId = obj['session_id'];
    }
    facts.push({ content: obj['content'], kind, sessionId });
  }
  return { facts, error: null };
}

export async function runReflect(raw: string, argv: string[] = []): Promise<number> {
  const { args, error: argError } = parseArgs(argv);
  if (argError) {
    process.stderr.write(`reflect: ${argError}\n`);
    return 2;
  }
  if (args.help) {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }

  const { facts, error: factError } = parseFacts(raw);
  if (factError) {
    process.stderr.write(`reflect: ${factError}\n`);
    return 2;
  }
  if (facts.length === 0) {
    process.stderr.write(
      'reflect: no facts on stdin — expected JSONL, e.g. {"content": "...", "kind": "fact"}\n',
    );
    return 2;
  }

  const command = process.env.SEME_MCP_CMD;
  if (!command) {
    process.stderr.write(
      'reflect: SEME_MCP_CMD is not set — point it at the seme MCP server command (see ~/.pi/agent/mcp.json, e.g. "node /path/to/seme-monorepo/apps/api/dist/mcp/mcp-server.js").\n',
    );
    return 2;
  }

  const session = args.session;
  const runId = logRun('memory-reflect', {
    status: 'invoked',
    context: { facts: facts.length, dry_run: args.dryRun, session },
  });

  let mcp: SemeMcp;
  try {
    mcp = new SemeMcp(command);
    await mcp.initialize();
  } catch (e) {
    const message = errorText(e);
    process.stderr.write(`reflect: ${message}\n`);
    finishRun(runId, { status: 'failed', exitCode: 1, message });
    return 1;
  }

  const eventIds: number[] = [];
  const prior: SemeMemory[] = [];
  let windowCount = 0;
  const list = await auditedCall(mcp, 'seme_list_memories', {
    status: 'active',
    limit: RECENT_WINDOW,
  });
  eventIds.push(list.eventId);
  if (list.call.ok) {
    prior.push(...parseMemories(list.call));
    windowCount = prior.length;
  } else {
    process.stderr.write(
      `reflect: seme_list_memories failed (${list.call.error?.message ?? 'unknown'}) — continuing with recall-only dedup\n`,
    );
  }

  process.stdout.write(
    `memory-reflect: ${facts.length} fact${facts.length === 1 ? '' : 's'} → session ${session}` +
      `${args.dryRun ? ' (dry run)' : ''} — dedup window: ${windowCount}\n`,
  );

  const counts = { saved: 0, already: 0, conflict: 0, failed: 0, unverified: 0, would: 0 };
  for (const fact of facts) {
    const target = fact.sessionId ?? session;
    const { outcome, eventIds: ids } = await processFact(
      mcp,
      { ...fact, sessionId: target },
      args.dryRun,
      prior,
    );
    eventIds.push(...ids);
    switch (outcome.status) {
      case 'saved':
        counts.saved++;
        if (!outcome.verified) counts.unverified++;
        process.stdout.write(
          `SAVED       turn ${slice(outcome.turnId, 18) || '(no id)'}  "${slice(fact.content)}" (${fact.kind})` +
            (outcome.verified
              ? ' — read-back verified\n'
              : ` — UNVERIFIED: ${outcome.note ?? 'read-back failed'}\n`),
        );
        break;
      case 'would-save':
        counts.would++;
        process.stdout.write(
          `WOULD-SAVE  "${slice(fact.content)}" (${fact.kind}) — dry run, nothing written\n`,
        );
        break;
      case 'already':
        counts.already++;
        process.stdout.write(
          `ALREADY     ${slice(outcome.memory.id, 18)}  "${slice(outcome.memory.value_text)}"` +
            (outcome.memory.observed_at
              ? ` (observed ${slice(outcome.memory.observed_at, 20)})`
              : '') +
            ' — nothing written\n',
        );
        break;
      case 'conflict':
        counts.conflict++;
        process.stdout.write(
          `CONFLICT    kept ${slice(outcome.kept.id, 18)}  seme: "${slice(outcome.kept.value_text)}" — incoming "${slice(fact.content)}" differs; kept seme's, flagged for review\n`,
        );
        break;
      case 'failed':
        counts.failed++;
        process.stdout.write(`FAILED      "${slice(fact.content)}" — ${outcome.message}\n`);
        break;
    }
  }
  mcp.close();

  const findings = counts.conflict + counts.failed + counts.unverified;
  const exit = findings > 0 ? 1 : 0;
  const message =
    `window=${windowCount} saved=${counts.saved}${args.dryRun ? ` would=${counts.would}` : ''} already=${counts.already}` +
    ` conflict=${counts.conflict} failed=${counts.failed} unverified=${counts.unverified}` +
    `; mcp events: ${eventIds.join(',') || 'none'}`;
  finishRun(runId, {
    status: 'completed',
    exitCode: exit,
    message,
  });
  process.stdout.write(
    `summary: ${message} — run ${runId}${exit === 0 ? '' : ` — exit ${exit} (findings need eyes)`}\n`,
  );
  return exit;
}

/** @public */
export async function main(): Promise<number> {
  return runReflect(await readStdin(), process.argv.slice(2));
}
