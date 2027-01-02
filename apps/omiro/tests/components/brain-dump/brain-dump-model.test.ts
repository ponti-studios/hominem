import { describe, expect, it } from 'vitest';

import {
  countLabel,
  dueLabel,
  moveToDay,
  toCommitInput,
  toDrafts,
} from '~/components/brain-dump/brain-dump-model';

const drafts = () =>
  toDrafts({
    tasks: [
      { title: 'Call the dentist', priority: 'high', dueAt: '2027-01-04T15:30:00.000Z' },
      { title: 'Email Sam' },
    ],
    notes: [{ content: 'Parked on level 3' }],
  });

describe('brain dump model', () => {
  it('keeps everything that was proposed, including what Omiro does not show', () => {
    expect(toCommitInput(drafts())).toEqual({
      tasks: [
        { title: 'Call the dentist', priority: 'high', dueAt: '2027-01-04T15:30:00.000Z' },
        { title: 'Email Sam' },
      ],
      notes: [{ content: 'Parked on level 3' }],
    });
  });

  it('leaves out what was dropped, and trims what was edited', () => {
    const [dentist, sam, note] = drafts();
    expect(
      toCommitInput([
        { ...dentist!, selected: false },
        { ...sam!, title: '  Email Sam Lee ' },
        { ...note!, selected: false },
      ]),
    ).toEqual({ tasks: [{ title: 'Email Sam Lee' }] });
  });

  it('refuses an empty choice or an item without text', () => {
    const all = drafts();
    expect(toCommitInput(all.map((draft) => ({ ...draft, selected: false })))).toBeNull();
    expect(toCommitInput([{ ...all[1]!, title: ' ' }])).toBeNull();
  });

  it('moves a task to another day at the same time', () => {
    const due = new Date(2027, 0, 4, 15, 30).toISOString();
    expect(moveToDay(due, new Date(2027, 0, 9, 8))).toBe(
      new Date(2027, 0, 9, 15, 30).toISOString(),
    );
    expect(moveToDay(null, new Date(2027, 0, 9, 8))).toBe(new Date(2027, 0, 9).toISOString());
    expect(moveToDay(due, null)).toBeNull();
  });

  it('labels counts and dates', () => {
    expect(countLabel(1, 2)).toBe('1 task, 2 notes');
    expect(countLabel(0, 1)).toBe('1 note');
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    expect(dueLabel(today.toISOString())).toBe('Today');
    today.setHours(15);
    expect(dueLabel(today.toISOString())).toMatch(/^Today, /);
    expect(dueLabel('soon')).toBeNull();
  });
});
