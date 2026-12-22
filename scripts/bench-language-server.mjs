#!/usr/bin/env node
/**
 * Benchmarks the tsrs language server (the process editors talk to) against this repo's actual
 * tsconfig graph. Command-line build timings don't answer questions about editor-only compiler
 * options, so this speaks the Language Server Protocol and measures what an editor waits on, for
 * consumers of the chat types:
 *
 *   - open + first hover      (cold cost of opening a file, project load included)
 *   - diagnostics round trip  (time until errors land)
 *   - references round trip   (cross-project "Find All References", run once from packages/chat)
 *
 * Build the workspace first (`pnpm build`), so type imports resolve.
 *
 * Usage:
 *   node scripts/bench-language-server.mjs [--label TEXT] [--runs N] [--json]
 *
 * Run it once, edit tsconfig.base.json / a package's tsconfig.json / a
 * paths override, run it again, and diff the numbers. Nothing here
 * mutates repo files.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { findPosition, LanguageServerClient, rssMb } from './lib/language-server-client.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2);
const label = args.includes('--label') ? args[args.indexOf('--label') + 1] : 'run';
const runs = args.includes('--runs') ? Number(args[args.indexOf('--runs') + 1]) : 1;
const asJson = args.includes('--json');

// Consumers of the chat types, each with a different project-reference relationship to
// packages/chat (direct reference, no reference at all, or a reference to the non-composite
// packages/rpc).
const CONSUMERS = [
  {
    label: 'apps/omiro',
    file: path.join(root, 'apps/omiro/services/chat/use-chat-generation.ts'),
    symbol: 'ChatGenerationController',
  },
  {
    label: 'packages/db',
    file: path.join(root, 'packages/db/src/services/chats/chat-generation.repository.ts'),
    symbol: 'GenerationHistoryEventPayload',
  },
  {
    label: 'packages/rpc',
    file: path.join(root, 'packages/rpc/src/types/chat.types.ts'),
    symbol: 'ChatMessageItem',
  },
  {
    label: 'services/api',
    file: path.join(root, 'services/api/src/chat/chat-generation-replay.ts'),
    symbol: 'GenerationHistoryEvent',
  },
];

const SOURCE_FILE = path.join(root, 'packages/chat/src/generation-machine/types.ts');
const SOURCE_SYMBOL = 'GenerationHistoryEvent';

async function benchConsumer({ file, symbol }) {
  const client = await LanguageServerClient.start(root);
  try {
    let t0 = performance.now();
    client.open(file);
    const position = findPosition(file, symbol);
    await client.hover(file, position);
    const openToFirstHover = performance.now() - t0;

    t0 = performance.now();
    await client.diagnostics(file);
    const diagnostics = performance.now() - t0;

    // An import that fails to resolve has no definition outside the file that imports it.
    const definitions = await client.definition(file, position);

    return {
      openToFirstHover,
      diagnostics,
      serverRssMb: rssMb(client.proc.pid),
      resolvedSymbol: definitions.some((uri) => uri !== pathToFileURL(file).href),
    };
  } finally {
    client.kill();
  }
}

async function benchReferences() {
  const position = findPosition(SOURCE_FILE, SOURCE_SYMBOL, { declaration: true });
  const client = await LanguageServerClient.start(root);
  try {
    client.open(SOURCE_FILE);
    const t0 = performance.now();
    const refs = await client.references(SOURCE_FILE, position);
    return { references: performance.now() - t0, referenceCount: refs?.length ?? null };
  } finally {
    client.kill();
  }
}

function fmt(ms) {
  return ms === undefined ? 'n/a' : `${ms.toFixed(0)}ms`;
}

const results = {};
for (const consumer of CONSUMERS) {
  const runsData = [];
  for (let i = 0; i < runs; i++) {
    process.stderr.write(
      `[bench-language-server] ${label} / ${consumer.label} run ${i + 1}/${runs}...\n`,
    );
    runsData.push(await benchConsumer(consumer));
  }
  const avg = (key) => runsData.reduce((sum, r) => sum + (r[key] ?? 0), 0) / runsData.length;
  results[consumer.label] = {
    openToFirstHover: avg('openToFirstHover'),
    diagnostics: avg('diagnostics'),
    serverRssMb: runsData[0].serverRssMb,
    resolvedSymbol: runsData[0].resolvedSymbol,
  };
}

process.stderr.write(`[bench-language-server] ${label} / references (from packages/chat)...\n`);
results.references = await benchReferences();

if (asJson) {
  console.log(JSON.stringify({ label, runs, results }, null, 2));
} else {
  console.log(`\n=== ${label} (${runs} run${runs > 1 ? 's' : ''}) ===`);
  console.log(
    `${'consumer'.padEnd(14)} ${'open'.padStart(8)} ${'diag'.padStart(8)} ${'RSS'.padStart(7)}  resolves?`,
  );
  for (const consumer of CONSUMERS) {
    const r = results[consumer.label];
    console.log(
      `${consumer.label.padEnd(14)} ${fmt(r.openToFirstHover).padStart(8)} ${fmt(r.diagnostics).padStart(8)} ${(r.serverRssMb ?? 'n/a') + 'MB'.padStart(2)}  ${r.resolvedSymbol ? 'yes' : 'NO'}`,
    );
  }
  console.log(
    `\nreferences (packages/chat, cross-project): ${fmt(results.references.references)}, found ${results.references.referenceCount}`,
  );
}
