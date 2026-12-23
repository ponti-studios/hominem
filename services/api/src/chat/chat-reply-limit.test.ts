import { describe, expect, it } from 'vitest';

import { createReplyLimit, cutReply } from './chat-reply-limit';

const reply = 'You spent £938.66. Dining led at £484.56. Gifts followed. Travel too. Want more?';
const limited = 'You spent £938.66. Dining led at £484.56. Gifts followed.';

describe('the limit on a reply with a card', () => {
  it('keeps three sentences, and an amount is not the end of one', () => {
    expect(cutReply(reply, 0)).toBe(limited);
  });

  it('counts unpunctuated lines, so a list cannot run past it', () => {
    expect(cutReply('Here:\n- Rent\n- Food\n- Travel\n- Gifts\n', 0)).toBe('Here:\n- Rent\n- Food');
  });

  it.each([1, 3, 7, 200])('shows the same text streamed %i characters at a time', (size) => {
    const limit = createReplyLimit();
    limit.arm();
    let shown = '';
    for (let at = 0; at < reply.length; at += size) shown += limit.push(reply.slice(at, at + size));

    expect(shown).toBe(limited);
    expect(limit.apply(reply)).toBe(limited);
  });

  it('leaves a reply without a card alone', () => {
    const limit = createReplyLimit();

    expect(limit.push(reply)).toBe(reply);
    expect(limit.apply(reply)).toBe(reply);
  });

  it('does not count what was said before the card', () => {
    const limit = createReplyLimit();
    limit.push('Let me look. ');
    limit.arm();

    expect(limit.push(reply)).toBe(limited);
  });
});
