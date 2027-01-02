import { describe, expect, it, vi } from 'vitest';

import { followResumeAnalysis } from '~/services/career/resume-analysis';

const encode = (text: string) => new TextEncoder().encode(text);
const frame = (event: object) => `data: ${JSON.stringify(event)}\n\n`;
const reading = { label: 'Reading…', percent: 20, stage: 'pdf-extraction' };
const done = {
  diff: { listChanges: [], scalarChanges: [] },
  label: 'Ready',
  percent: 100,
  stage: 'done',
};

function follow(chunks: Uint8Array[], signal = new AbortController().signal) {
  const onEvent = vi.fn();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
  return { onEvent, result: followResumeAnalysis({ body, onEvent, signal }) };
}

describe('followResumeAnalysis', () => {
  it('joins events split mid-character and stops at the last one', async () => {
    const bytes = encode(frame(reading) + frame(done));
    const split = bytes.indexOf(0xe2) + 1;
    const { onEvent, result } = follow([bytes.slice(0, split), bytes.slice(split)]);
    await expect(result).resolves.toEqual(done);
    expect(onEvent.mock.calls.flat()).toEqual([reading, done]);
  });

  it('ends on a failure at any stage', async () => {
    const failed = { ...reading, error: true, errorMessage: 'Scanned PDF' };
    await expect(follow([encode(frame(failed))]).result).resolves.toEqual(failed);
  });

  it('rejects when the stream drops first, so it can be opened again', async () => {
    await expect(follow([encode(frame(reading))]).result).rejects.toThrow('ended early');
  });

  it('skips an event it does not understand', async () => {
    const { onEvent, result } = follow([encode(frame({ stage: 'new-stage' }) + frame(done))]);
    await expect(result).resolves.toEqual(done);
    expect(onEvent).toHaveBeenCalledOnce();
  });
});
