import { describe, expect, it } from 'vitest';

import { SentenceChunker } from './speech-chunker';

function feed(chunker: SentenceChunker, text: string, size = 7): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) out.push(...chunker.push(text.slice(i, i + size)));
  return out;
}

describe('SentenceChunker', () => {
  it('sends the first sentence as soon as it is complete', () => {
    const chunker = new SentenceChunker();
    expect(chunker.push('Start with songs you already love')).toEqual([]);
    expect(chunker.push('. Then')).toEqual(['Start with songs you already love.']);
  });

  it('waits for the next character before treating a full stop as the end', () => {
    const chunker = new SentenceChunker();
    expect(chunker.push('Version 3.5 is out and it is quite a lot faster than before.')).toEqual(
      [],
    );
    expect(chunker.flush()).toEqual([
      'Version 3.5 is out and it is quite a lot faster than before.',
    ]);
  });

  it('does not split on abbreviations, initials or addresses', () => {
    const chunker = new SentenceChunker();
    const out = [
      ...chunker.push(
        'Ask Dr. Patel about it, or see example.com for the details of that plan. Next.',
      ),
      ...chunker.flush(),
    ];
    expect(out).toEqual([
      'Ask Dr. Patel about it, or see example.com for the details of that plan.',
      'Next.',
    ]);
  });

  it('joins short sentences after the first so clips are not tiny', () => {
    const chunker = new SentenceChunker();
    const out = [
      ...feed(
        chunker,
        'Practice every day without fail. Keep it short. Yes. Really short. Then add a teacher who can catch bad habits early. Done.',
      ),
      ...chunker.flush(),
    ];
    expect(out[0]).toBe('Practice every day without fail.');
    expect(out[1]).toBe(
      'Keep it short. Yes. Really short. Then add a teacher who can catch bad habits early.',
    );
    expect(out[2]).toBe('Done.');
  });

  it('cuts a very long sentence at a comma or space', () => {
    const chunker = new SentenceChunker();
    const long = `${'word '.repeat(40)}, and then ${'more '.repeat(40)}end.`;
    const out = [...feed(chunker, long), ...chunker.flush()];
    expect(out.length).toBeGreaterThan(1);
    expect(out.every((piece) => piece.length <= 305)).toBe(true);
    expect(out.join(' ').replace(/\s+/g, ' ')).toBe(long.replace(/\s+/g, ' ').trim());
  });

  it('treats a newline as a break and returns the unfinished tail on flush', () => {
    const chunker = new SentenceChunker();
    expect(chunker.push('First, a heading for the list\nSecond')).toEqual([
      'First, a heading for the list',
    ]);
    expect(chunker.flush()).toEqual(['Second']);
    expect(chunker.flush()).toEqual([]);
  });

  it('keeps every word, in order, whatever the chunk size', () => {
    const text =
      'Learning guitar as an adult is mostly about habit. Short daily sessions beat long weekend ones, so pick fifteen minutes. Use songs you love! Is that clear? Good.';
    for (const size of [1, 3, 11, 50, 500]) {
      const chunker = new SentenceChunker();
      const out = [...feed(chunker, text, size), ...chunker.flush()];
      expect(out.join(' ')).toBe(text);
    }
  });
});
