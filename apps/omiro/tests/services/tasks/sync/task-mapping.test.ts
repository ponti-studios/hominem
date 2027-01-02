import { describe, expect, it } from 'vitest';

import { changedServerFields, withWholeSlot } from '~/services/tasks/sync/task-mapping';

import { makeTaskListItem } from '../../../fixtures';

const NINE = '2026-11-17T09:00:00.000Z';
const TEN = '2026-11-17T10:00:00.000Z';

describe('withWholeSlot', () => {
  it('keeps a slot that ends after it starts', () => {
    const task = makeTaskListItem('a', { startAt: NINE, endAt: TEN });
    expect(withWholeSlot(task)).toEqual(task);
  });

  it.each([
    ['ends before it starts', { startAt: TEN, endAt: NINE, dueAt: null }, TEN],
    ['ends when it starts', { startAt: NINE, endAt: NINE, dueAt: null }, NINE],
    ['never ends', { startAt: NINE, endAt: null, dueAt: null }, NINE],
    ['never ends but has a deadline', { startAt: NINE, endAt: null, dueAt: TEN }, TEN],
  ])('turns a slot that %s into a due time', (_case, times, dueAt) => {
    expect(withWholeSlot(times)).toEqual({ startAt: null, endAt: null, dueAt });
  });
});

describe('changedServerFields', () => {
  const before = makeTaskListItem('a', { startAt: NINE, endAt: TEN, durationMinutes: 60 });

  it('sends only what changed', () => {
    expect(changedServerFields(before, { ...before, notes: 'Bring the form' })).toEqual({
      description: 'Bring the form',
    });
    expect(changedServerFields(before, { ...before, priority: 'high' })).toEqual({
      priority: 'high',
    });
    expect(changedServerFields(before, before)).toEqual({});
  });

  it('sends both ends of a slot, which the server refuses apart', () => {
    const endAt = '2026-11-17T10:30:00.000Z';
    expect(changedServerFields(before, { ...before, durationMinutes: 90, endAt })).toEqual({
      durationMinutes: 90,
      scheduledEndAt: endAt,
      scheduledStartAt: NINE,
    });
  });
});
