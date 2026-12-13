import { describe, expect, it, vi } from 'vitest';

import { StreamedReplySpeech, toSpeakable, type SpeechChunkPayload } from './speech-stream';

vi.mock('@hominem/ai', () => ({ synthesizeSpeechStream: vi.fn() }));
vi.mock('@hominem/telemetry', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));

const clipFor = (text: string) => ({
  buffer: Buffer.from(`audio:${text}`),
  mimeType: 'audio/mpeg',
  generationId: 'gen',
});

function setup(synthesize = async (text: string) => clipFor(text)) {
  const sent: SpeechChunkPayload[] = [];
  const speech = new StreamedReplySpeech({ emit: (payload) => sent.push(payload), synthesize });
  return { speech, sent };
}

const REPLY =
  'Practice every day without fail. Pick songs you already love because that keeps you coming back to the guitar. Add a teacher.';

describe('StreamedReplySpeech', () => {
  it('speaks each sentence as it completes, before the reply is done', async () => {
    const { speech, sent } = setup();
    speech.push('Practice every day without fail. Pick');
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(Buffer.from(sent[0]!.data, 'base64').toString()).toBe(
      'audio:Practice every day without fail.',
    );
    expect(sent[0]).toMatchObject({ index: 0, final: false, mimeType: 'audio/mpeg' });
  });

  it('sends clips in order even when a later one finishes first', async () => {
    const delays: Record<string, number> = { 'Practice every day without fail.': 30 };
    const { speech, sent } = setup(async (text) => {
      await new Promise((resolve) => setTimeout(resolve, delays[text] ?? 0));
      return clipFor(text);
    });
    speech.push(REPLY);
    await speech.finish();
    expect(sent.map((chunk) => chunk.index)).toEqual([0, 1, 2]);
    expect(sent.at(-1)).toMatchObject({ final: true, data: '' });
  });

  it('returns the whole reply as one audio buffer', async () => {
    const { speech } = setup();
    speech.push(REPLY);
    const audio = await speech.finish();
    expect(audio?.buffer.toString()).toBe(
      'audio:Practice every day without fail.audio:Pick songs you already love because that keeps you coming back to the guitar. Add a teacher.',
    );
    expect(audio?.mimeType).toBe('audio/mpeg');
  });

  it('never has more than four requests in flight', async () => {
    let active = 0;
    let peak = 0;
    const { speech } = setup(async (text) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return clipFor(text);
    });
    speech.push(
      Array.from(
        { length: 20 },
        (_, i) => `This is sentence number ${i} of the long reply, and it keeps going.`,
      ).join(' '),
    );
    await speech.finish();
    expect(peak).toBeLessThanOrEqual(4);
  });

  it('gives up on audio after a failed clip but still closes the stream', async () => {
    const { speech, sent } = setup(async (text) => {
      if (text.startsWith('Pick')) throw new Error('boom');
      return clipFor(text);
    });
    speech.push(REPLY);
    await expect(speech.finish()).resolves.toBeNull();
    expect(sent.at(-1)).toMatchObject({ final: true });
    expect(sent.every((chunk) => !chunk.data || chunk.index === 0)).toBe(true);
  });

  it('sends nothing after cancel', async () => {
    const { speech, sent } = setup();
    speech.cancel();
    speech.push(REPLY);
    await expect(speech.finish()).resolves.toBeNull();
    expect(sent).toEqual([]);
  });
});

describe('StreamedReplySpeech retries', () => {
  it('drops what was spoken when the provider turn is retried', async () => {
    const { speech, sent } = setup();
    speech.push('First try says this very thing. And this');
    await vi.waitFor(() => expect(sent).toHaveLength(1));

    speech.reset();
    speech.push('Second try says that very much. ');
    const spoken = await speech.finish();

    const heard = sent.map((clip) => Buffer.from(clip.data, 'base64').toString());
    expect(heard).toEqual([
      'audio:First try says this very thing.',
      'audio:Second try says that very much.',
      '',
    ]);
    // The closing marker comes after only the new attempt's single clip, and numbering starts over.
    expect(sent.map((clip) => clip.index)).toEqual([0, 0, 1]);
    expect(sent.at(-1)?.final).toBe(true);
    expect(spoken?.buffer.toString()).toBe('audio:Second try says that very much.');
  });

  it('never sends a clip from the abandoned attempt that finishes late', async () => {
    let release: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { speech, sent } = setup(async (text) => {
      if (text.startsWith('Abandoned')) await slow;
      return clipFor(text);
    });
    speech.push('Abandoned sentence goes right here. ');
    speech.reset();
    speech.push('Kept sentence goes right here. ');
    release();
    const spoken = await speech.finish();

    const heard = sent
      .filter((clip) => !clip.final)
      .map((clip) => Buffer.from(clip.data, 'base64').toString());
    expect(heard).toEqual(['audio:Kept sentence goes right here.']);
    expect(spoken?.buffer.toString()).toBe('audio:Kept sentence goes right here.');
  });

  it('forgets a failed clip from the abandoned attempt', async () => {
    const { speech } = setup(async (text) => {
      if (text.startsWith('Bad')) throw new Error('speech down');
      return clipFor(text);
    });
    speech.push('Bad sentence goes first for sure. ');
    await new Promise((resolve) => setTimeout(resolve, 5));
    speech.reset();
    speech.push('Good sentence goes second for sure. ');
    const spoken = await speech.finish();

    expect(spoken?.buffer.toString()).toBe('audio:Good sentence goes second for sure.');
  });
});

describe('toSpeakable', () => {
  it('turns markdown into plain words', () => {
    expect(
      toSpeakable('## Plan\n- **Practice** daily\n- See [a teacher](https://x.com)\n1. `Tune` up'),
    ).toBe('Plan Practice daily See a teacher Tune up');
  });

  it('drops code blocks', () => {
    expect(toSpeakable('Try this:\n```ts\nconst a = 1;\n```\nThen stop.')).toBe(
      'Try this: Then stop.',
    );
  });
});
