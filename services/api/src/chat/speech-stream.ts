import { synthesizeSpeechStream } from '@hominem/ai';
import { logger } from '@hominem/telemetry';

import { SentenceChunker } from './speech-chunker';

// Speech requests allowed in flight at once. A long reply is dozens of sentences; sending them all
// together trips provider rate limits and gains nothing, since playback is one clip at a time.
const MAX_IN_FLIGHT = 4;

export type SpeechChunkPayload = {
  type: 'speech-chunk';
  index: number;
  mimeType: string;
  data: string;
  final: boolean;
};

export type SpokenAudio = {
  buffer: Buffer;
  mimeType: string;
  generationId: string | null;
  // How many clips the reply was made of, so what the listener heard can be compared with it.
  clipCount: number;
};

type Clip = { buffer: Buffer; mimeType: string; generationId: string | null };

type Synthesize = (text: string) => Promise<Clip>;

async function synthesizeClip(text: string): Promise<Clip> {
  const { stream, mimeType, generationId } = await synthesizeSpeechStream({ text });
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) parts.push(value);
  }
  return { buffer: Buffer.concat(parts), mimeType, generationId };
}

// What the model writes is markdown; what the listener should hear is plain words.
export function toSpeakable(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/(\*\*|__|\*|_)(\S[^*_]*?)\1/g, '$2')
    .replace(/\s+/g, ' ')
    .trim();
}

// Speaks a reply while it is still being written. Feed it text as it arrives with `push`; each
// finished sentence is synthesized right away and handed to `emit` in order. `finish` flushes the
// last sentence, waits for the rest, and returns the whole reply's audio as one file's bytes (clips
// are mp3 frames, so joining them is valid) for storing and replay.
//
// Audio is best effort: if any clip fails, no more are sent, the closing event still goes out so
// the player doesn't wait, and `finish` returns null. The text reply is unaffected.
export class StreamedReplySpeech {
  private chunker = new SentenceChunker();
  private clips: Promise<Clip | null>[] = [];
  // Bumped by reset(), so work that belongs to an abandoned attempt knows to drop itself.
  private attempt = 0;
  private readonly emit: (payload: SpeechChunkPayload) => void;
  private readonly synthesize: Synthesize;
  private waiting: Array<() => void> = [];
  private inFlight = 0;
  private emitted = Promise.resolve();
  private failed = false;
  private cancelled = false;
  private characters = 0;

  constructor(options: { emit: (payload: SpeechChunkPayload) => void; synthesize?: Synthesize }) {
    this.emit = options.emit;
    this.synthesize = options.synthesize ?? synthesizeClip;
  }

  get characterCount(): number {
    return this.characters;
  }

  push(delta: string): void {
    for (const piece of this.chunker.push(delta)) this.speak(piece);
  }

  cancel(): void {
    this.cancelled = true;
  }

  // The provider turn was retried from the start, so whatever was spoken so far belongs to text
  // that is no longer the reply. Drop it: clips still being made are never sent, and the stored
  // audio only ever holds the attempt that is committed.
  reset(): void {
    this.attempt += 1;
    this.chunker = new SentenceChunker();
    this.clips = [];
    this.emitted = Promise.resolve();
    this.failed = false;
    this.characters = 0;
  }

  async finish(): Promise<SpokenAudio | null> {
    for (const piece of this.chunker.flush()) this.speak(piece);
    const clips = await Promise.all(this.clips);
    await this.emitted;
    if (this.cancelled) return null;
    this.emit({ type: 'speech-chunk', index: clips.length, mimeType: '', data: '', final: true });
    const good = clips.filter((clip): clip is Clip => clip !== null);
    const first = good[0];
    if (this.failed || !first || good.length !== clips.length) return null;
    return {
      buffer: Buffer.concat(good.map((clip) => clip.buffer)),
      mimeType: first.mimeType,
      generationId: first.generationId,
      clipCount: good.length,
    };
  }

  private speak(piece: string): void {
    const text = toSpeakable(piece);
    if (!text) return;
    this.characters += text.length;
    const index = this.clips.length;
    const attempt = this.attempt;
    const clip = this.acquire()
      .then(() => this.run(text, attempt))
      .finally(() => this.release());
    this.clips.push(clip);
    // Clips go out in order whatever order they finish in.
    this.emitted = Promise.all([this.emitted, clip]).then(([, ready]) => {
      if (!ready || attempt !== this.attempt || this.failed || this.cancelled) return;
      this.emit({
        type: 'speech-chunk',
        index,
        mimeType: ready.mimeType,
        data: ready.buffer.toString('base64'),
        final: false,
      });
    });
  }

  private async run(text: string, attempt: number): Promise<Clip | null> {
    if (attempt !== this.attempt || this.failed || this.cancelled) return null;
    try {
      return await this.synthesize(text);
    } catch (error) {
      if (attempt !== this.attempt) return null;
      this.failed = true;
      logger.warn('chat_speech_stream_clip_failed', {
        error: error instanceof Error ? error.message : 'Speech synthesis failed',
      });
      return null;
    }
  }

  private acquire(): Promise<void> {
    if (this.inFlight < MAX_IN_FLIGHT) {
      this.inFlight += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => this.waiting.push(resolve));
  }

  private release(): void {
    const next = this.waiting.shift();
    if (next) next();
    else this.inFlight -= 1;
  }
}
