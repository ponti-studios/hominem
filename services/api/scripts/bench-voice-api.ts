/**
 * Times a spoken chat turn through the real chat API, with no app: it sends the same request the
 * phone sends (new chat, responseModality "audio") to a running API and records when each event
 * arrives. It then plays the clips back in a simulation to find any silence between them.
 *
 * Also runs the same prompt as a text-only turn, so the cost of speaking shows up as the
 * difference between the two.
 *
 * Usage (API running on the real AI, signed-in test account from `pnpm e2e:setup`):
 *   eval "$(pnpm --silent e2e:setup 2>/dev/null | grep 'export ')"
 *   pnpm bench-voice-api
 *   BENCH_LENGTHS=standard,deep BENCH_RUNS=2 BENCH_PROMPT="..." pnpm bench-voice-api
 *
 * Needs API_URL (default http://localhost:4040) and E2E_SESSION_COOKIE. Local APIs only, since it
 * creates and deletes chats on the test account. Spends real money (a few cents a run).
 */

import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { z } from 'zod';

const API_URL = (process.env.API_URL ?? 'http://localhost:4040').replace(/\/$/, '');
const COOKIE = process.env.E2E_SESSION_COOKIE;
const PROMPT =
  process.env.BENCH_PROMPT ?? 'What is a good way to learn to play the guitar as an adult?';
const LENGTHS = (process.env.BENCH_LENGTHS ?? 'brief,standard').split(',');
const RUNS = Number(process.env.BENCH_RUNS ?? 1);

if (!['localhost', '127.0.0.1'].includes(new URL(API_URL).hostname)) {
  console.error(`Refusing to run against ${API_URL}: this creates and deletes chats.`);
  process.exit(1);
}
if (!COOKIE) {
  console.error('E2E_SESSION_COOKIE is required (run `pnpm e2e:setup` and export its output).');
  process.exit(1);
}

type Clip = { index: number; arrivedAt: number; bytes: Buffer };
type Turn = {
  chatId: string | null;
  firstText: number;
  lastText: number;
  committed: number;
  closed: number;
  clips: Clip[];
  chars: number;
};

const benchEvent = z.object({
  type: z.string(),
  payload: z.object({ chatId: z.string().optional() }).catchall(z.unknown()),
});

const ms = (since: number) => Math.round(performance.now() - since);

function seconds(bytes: Buffer): number {
  const dir = mkdtempSync(join(tmpdir(), 'bench-voice-api-'));
  try {
    const file = join(dir, 'clip.mp3');
    writeFileSync(file, bytes);
    return Number(
      execFileSync(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file],
        {
          encoding: 'utf8',
        },
      ).trim(),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function runTurn(responseModality: 'text' | 'audio', responseLength: string): Promise<Turn> {
  const startedAt = performance.now();
  const response = await fetch(`${API_URL}/api/chats/start-stream`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: COOKIE ?? '', origin: API_URL },
    body: JSON.stringify({
      generationId: randomUUID(),
      title: 'bench',
      message: PROMPT,
      responseModality,
      responseLength,
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!response.ok || !response.body)
    throw new Error(`start-stream failed: HTTP ${response.status}`);

  const turn: Turn = {
    chatId: null,
    firstText: -1,
    lastText: -1,
    committed: -1,
    closed: -1,
    clips: [],
    chars: 0,
  };
  const decoder = new TextDecoder();
  let buffer = '';
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    for (let cut = buffer.indexOf('\n\n'); cut >= 0; cut = buffer.indexOf('\n\n')) {
      const frame = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      const data = frame
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .join('');
      if (!data || data === '[DONE]') continue;
      const event = benchEvent.parse(JSON.parse(data));
      const at = ms(startedAt);
      if (event.type === 'generation.accepted' && event.payload.chatId !== undefined)
        turn.chatId = String(event.payload.chatId);
      if (event.type === 'text-delta') {
        if (turn.firstText < 0) turn.firstText = at;
        turn.lastText = at;
        turn.chars += String(event.payload.text).length;
      }
      if (event.type === 'speech-chunk') {
        if (event.payload.final) turn.closed = at;
        else
          turn.clips.push({
            index: Number(event.payload.index),
            arrivedAt: at,
            bytes: Buffer.from(String(event.payload.data), 'base64'),
          });
      }
      if (event.type === 'generation.committed') turn.committed = at;
      if (event.type === 'generation.failed')
        throw new Error(`generation failed: ${data.slice(0, 200)}`);
    }
  }
  return turn;
}

async function removeChat(chatId: string | null) {
  if (!chatId) return;
  await fetch(`${API_URL}/api/chats/${chatId}`, {
    method: 'DELETE',
    headers: { cookie: COOKIE ?? '', origin: API_URL },
  }).catch(() => undefined);
}

// Plays the clips back to back from when the first arrived, and totals the silence between them.
function playback(clips: Clip[]) {
  let playhead = clips[0]?.arrivedAt ?? 0;
  let silence = 0;
  let longest = 0;
  let audioSeconds = 0;
  for (const [index, clip] of clips.entries()) {
    if (index > 0 && clip.arrivedAt > playhead) {
      const gap = clip.arrivedAt - playhead;
      silence += gap;
      longest = Math.max(longest, gap);
      playhead = clip.arrivedAt;
    }
    const length = seconds(clip.bytes);
    audioSeconds += length;
    playhead += length * 1000;
  }
  return {
    silence: Math.round(silence),
    longest: Math.round(longest),
    audioSeconds: Math.round(audioSeconds),
  };
}

console.log(`api ${API_URL}\nprompt: ${PROMPT}\n`);
for (const length of LENGTHS) {
  for (let run = 1; run <= RUNS; run++) {
    const text = await runTurn('text', length);
    await removeChat(text.chatId);
    const spoken = await runTurn('audio', length);
    await removeChat(spoken.chatId);
    const heard = playback(spoken.clips);
    const first = spoken.clips[0]?.arrivedAt ?? -1;
    console.log(
      `${length} run ${run}: ${spoken.chars} characters, ${heard.audioSeconds}s of speech in ${spoken.clips.length} clips\n` +
        `  text-only turn      first words ${text.firstText} ms, committed ${text.committed} ms\n` +
        `  spoken turn         first words ${spoken.firstText} ms, text done ${spoken.lastText} ms, committed ${spoken.committed} ms\n` +
        `  voice starts        ${first} ms after the request (${first - spoken.firstText} ms after first words)\n` +
        `  last clip arrives   ${spoken.clips.at(-1)?.arrivedAt ?? -1} ms\n` +
        `  silence in playback ${heard.silence} ms total, longest gap ${heard.longest} ms\n` +
        `  cost of speaking    +${spoken.committed - text.committed} ms to commit\n`,
    );
  }
}
