import { describe, expect, it } from 'vitest';

import { emailHint } from '~/components/auth/email-hint';

describe('emailHint', () => {
  it('asks for an address when the field is empty', () => {
    expect(emailHint('', false)).toBe('Type your email');
  });

  it('walks the address through its missing pieces', () => {
    expect(emailHint('charles ponti', false)).toBe('No spaces, please');
    expect(emailHint('charles', false)).toBe('Add the @');
    expect(emailHint('charles@', false)).toBe('Now the domain');
    expect(emailHint('charles@gmail', false)).toBe('Add the extension, like .com');
    expect(emailHint('charles@gmail.c', false)).toBe('Finish the extension');
  });

  it('only blesses an address the send button would accept', () => {
    expect(emailHint('charles@gmail.com', true)).toBe('Looks good. Press enter to send');
    expect(emailHint('charles@gmail.com', false)).toBe('Check the address');
  });
});
