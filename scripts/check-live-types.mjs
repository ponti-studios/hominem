#!/usr/bin/env node
/**
 * Answers the actual question behind the dev:types watcher: if you edit a
 * type in packages/chat WITHOUT rebuilding, does a given consumer's
 * language-service session see the edit live, or does it stay stuck on
 * whatever `.d.ts` is sitting in that package's build/ directory?
 *
 * Method: temporarily add a unique JSDoc marker above real exported
 * declarations in packages/chat (no shape change, so nothing can fail to
 * typecheck), then for each consumer start the tsrs language server — the
 * one VS Code runs — open the consuming file, and hover the imported name.
 * If the marker comes back in the hover text, that consumer is reading live
 * source. If not, it's reading stale build output. The source edits are
 * always reverted, including on failure.
 *
 * Build packages/chat first, so there is build output to be stale against.
 *
 * Usage: node scripts/check-live-types.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { findPosition, LanguageServerClient } from './lib/language-server-client.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const p = (...parts) => path.join(root, ...parts);

const MACHINE_TYPES = p('packages/chat/src/generation-machine/types.ts');
const CHAT_TYPES = p('packages/chat/src/chat.types.ts');
const now = Date.now();

const PROBES = [
  {
    label: 'packages/db (has an explicit tsconfig `paths` override to build/*.d.ts)',
    file: p('packages/db/src/services/chats/chat-generation.repository.ts'),
    source: MACHINE_TYPES,
    symbol: 'GenerationHistoryEventPayload',
    marker: `LIVE_CHECK_PAYLOAD_${now}`,
  },
  {
    label: 'services/api (imports @hominem/chat)',
    file: p('services/api/src/chat/chat-generation-replay.ts'),
    source: MACHINE_TYPES,
    symbol: 'GenerationHistoryEvent',
    marker: `LIVE_CHECK_EVENT_${now}`,
  },
  {
    label: 'packages/rpc (canonical chat type re-export)',
    file: p('packages/rpc/src/types/chat.types.ts'),
    source: CHAT_TYPES,
    symbol: 'ChatMessageItem',
    marker: `LIVE_CHECK_MESSAGE_${now}`,
  },
];

const originals = new Map(PROBES.map(({ source }) => [source, readFileSync(source, 'utf8')]));

function applyMarkers() {
  const edited = new Map(originals);
  for (const { source, symbol, marker } of PROBES) {
    const lines = edited.get(source).split('\n');
    lines.splice(findPosition(source, symbol, { declaration: true }).line, 0, `/** ${marker} */`);
    writeFileSync(source, lines.join('\n'));
    edited.set(source, lines.join('\n'));
  }
}

async function probeOne({ label, file, symbol, marker }) {
  const client = await LanguageServerClient.start(root);
  try {
    client.open(file);
    const hover = await client.hover(file, findPosition(file, symbol));
    if (!hover) throw new Error(`No hover for ${symbol} in ${file}.`);
    return { label, seesLive: hover.includes(marker) };
  } finally {
    client.kill();
  }
}

function restore() {
  for (const [source, original] of originals) writeFileSync(source, original);
}
process.on('SIGINT', () => {
  restore();
  process.exit(1);
});

try {
  // findPosition reads the file on disk, so each marker is written before the next is placed.
  applyMarkers();

  const results = [];
  for (const probe of PROBES) {
    process.stderr.write(`[check-live-types] probing ${probe.label}...\n`);
    results.push(await probeOne(probe));
  }

  console.log('\n=== live-type visibility (no rebuild of packages/chat) ===');
  for (const r of results) {
    console.log(`${r.seesLive ? '✅ LIVE ' : '❌ STALE'}  ${r.label}`);
  }
} finally {
  restore();
  console.log('\nReverted the packages/chat edits.');
}
