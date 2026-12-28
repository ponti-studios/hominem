/**
 * Measures how long a spoken reply takes, with no app, API server or database: it runs the same
 * model call the chat engine makes (same prompt builder, model, token limit and reasoning) and the
 * same speech call, straight against OpenRouter with the key from the environment.
 *
 * It times two ways of turning the reply into audio:
 *   buffered  what the API does today: wait for the whole reply text, then synthesize it once.
 *   streamed  cut the text into sentences as it arrives and synthesize each one right away.
 *
 * Usage (from services/api):
 *   pnpm bench-voice                          # brief, standard and detailed replies
 *   BENCH_LENGTHS=standard BENCH_RUNS=3 pnpm bench-voice
 *   BENCH_PROMPT="Explain how a bill becomes law" pnpm bench-voice
 *
 * It spends real money (a few cents a run). Numbers are milliseconds from the moment the request
 * is sent, which is when the phone's transcript would reach the API.
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  CHAT_MODEL,
  getReasoningConfig,
  streamChatCompletion,
  synthesizeSpeechStream,
} from '@hominem/ai';
import { getMaxOutputTokens } from '@hominem/chat/reply-profile';

import { buildMessages } from '../src/chat/chat-generation-input';
import { buildChatSystemPrompt } from '../src/chat/chat-prompts';
import { SentenceChunker } from '../src/chat/speech-chunker';

type Length = 'brief' | 'standard' | 'deep';

const PROMPT =
  process.env.BENCH_PROMPT ?? 'What is a good way to learn to play the guitar as an adult?';
const isLength = (value: string): value is Length =>
  value === 'brief' || value === 'standard' || value === 'deep';
const LENGTHS = (process.env.BENCH_LENGTHS ?? 'brief,standard').split(',').filter(isLength);
const RUNS = Number(process.env.BENCH_RUNS ?? 1);

type Clip = {
  text: string;
  requestedAt: number;
  firstByteAt: number;
  doneAt: number;
  bytes: Buffer;
};

function elapsed(since: number) {
  return Math.round(performance.now() - since);
}

// Speech for one piece of text. Records when the request went out, when the first audio byte came
// back (the earliest a player could start), and when the last one did.
async function speak(text: string, startedAt: number): Promise<Clip> {
  const requestedAt = elapsed(startedAt);
  const { stream } = await synthesizeSpeechStream({ text });
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  let firstByteAt = -1;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      if (firstByteAt < 0) firstByteAt = elapsed(startedAt);
      parts.push(value);
    }
  }
  return {
    text,
    requestedAt,
    firstByteAt,
    doneAt: elapsed(startedAt),
    bytes: Buffer.concat(parts),
  };
}

function durationSeconds(clip: Clip): number {
  const dir = mkdtempSync(join(tmpdir(), 'bench-voice-'));
  try {
    const file = join(dir, 'clip.mp3');
    writeFileSync(file, clip.bytes);
    const out = execFileSync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file],
      { encoding: 'utf8' },
    );
    return Number(out.trim());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Plays the clips back to back from the moment the first one is ready, and reports how long the
// listener would sit in silence between them.
function playback(clips: Clip[]) {
  let playhead = clips[0]?.firstByteAt ?? 0;
  let silence = 0;
  let longestGap = 0;
  for (const [index, clip] of clips.entries()) {
    if (index > 0 && clip.doneAt > playhead) {
      const gap = clip.doneAt - playhead;
      silence += gap;
      longestGap = Math.max(longestGap, gap);
      playhead = clip.doneAt;
    }
    playhead += durationSeconds(clip) * 1000;
  }
  return {
    silence: Math.round(silence),
    longestGap: Math.round(longestGap),
    endsAt: Math.round(playhead),
  };
}

async function runOne(length: Length) {
  const messages = buildMessages([], PROMPT, buildChatSystemPrompt(length), length);
  const startedAt = performance.now();
  const chunker = new SentenceChunker();
  const speaking: Promise<Clip>[] = [];
  let text = '';
  let firstToken = -1;

  const stream = streamChatCompletion({
    model: CHAT_MODEL,
    messages,
    maxTokens: getMaxOutputTokens(CHAT_MODEL),
    reasoning: getReasoningConfig(CHAT_MODEL) ?? undefined,
  });
  for await (const chunk of stream) {
    const delta = chunk.choices?.[0]?.delta?.content;
    if (!delta) continue;
    if (firstToken < 0) firstToken = elapsed(startedAt);
    text += delta;
    // Streamed mode: a finished sentence goes to speech while the model is still writing.
    for (const sentence of chunker.push(delta)) speaking.push(speak(sentence, startedAt));
  }
  const textDone = elapsed(startedAt);
  for (const sentence of chunker.flush()) speaking.push(speak(sentence, startedAt));

  // Let the streamed clips finish first so the two modes don't compete for the connection.
  const clips = await Promise.all(speaking);
  const streamed = playback(clips);

  // Buffered mode, the way the API does it today: one request for the whole text, sent only once
  // the model is done.
  const whole = await speak(text.trim().slice(0, 2_000), startedAt);
  const bufferedSeconds = durationSeconds(whole);

  return {
    length,
    words: text.trim().split(/\s+/).length,
    chars: text.length,
    firstToken,
    textDone,
    // Time until sound could start.
    bufferedStart: whole.firstByteAt - whole.requestedAt + textDone,
    bufferedAllAudio: whole.doneAt - whole.requestedAt + textDone,
    streamedStart: clips[0]?.firstByteAt ?? -1,
    streamedAllAudio: Math.max(...clips.map((clip) => clip.doneAt)),
    clips: clips.length,
    silence: streamed.silence,
    longestGap: streamed.longestGap,
    audioSeconds: Math.round(bufferedSeconds),
  };
}

async function main() {
  console.log(`model ${CHAT_MODEL}\nprompt: ${PROMPT}\n`);
  const rows = [];
  for (const length of LENGTHS) {
    for (let run = 1; run <= RUNS; run++) {
      const row = await runOne(length);
      rows.push(row);
      console.log(
        `${length} run ${run}: ${row.words} words, ${row.audioSeconds}s of speech, ${row.clips} clips\n` +
          `  first token        ${row.firstToken} ms\n` +
          `  text finished      ${row.textDone} ms\n` +
          `  buffered: sound starts ${row.bufferedStart} ms, all audio ${row.bufferedAllAudio} ms\n` +
          `  streamed: sound starts ${row.streamedStart} ms, all audio ${row.streamedAllAudio} ms\n` +
          `  streamed silence between clips ${row.silence} ms (longest ${row.longestGap} ms)\n`,
      );
    }
  }
}

await main();
