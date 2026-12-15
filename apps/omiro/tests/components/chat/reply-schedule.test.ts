import { expect, it } from 'vitest';

import { parseReplySchedule } from '~/components/chat/reply-schedule';
const rows = '- **9:30–11:30** Writing\n- **11:30 – 12:00** Walk';
it('shows only the explanation supplied in the response', () => {
  expect(
    parseReplySchedule('Start at 9:30.\n\n' + rows + '\n\n**Why this time:** Before lunch.'),
  ).toEqual({
    intro: 'Start at 9:30.',
    rows: [
      { time: '9:30 – 11:30', activity: 'Writing' },
      { time: '11:30 – 12:00', activity: 'Walk' },
    ],
    reason: 'Before lunch.',
  });
  expect(parseReplySchedule(rows)?.reason).toBe('');
});
it.each([
  rows + '\nMore details',
  '9:30–10:00 Call',
  '```\n' + rows + '\n```',
  rows + '\n12:00-13:00 [Link](url)',
])('preserves ordinary markdown %s', (content) => expect(parseReplySchedule(content)).toBeNull());
