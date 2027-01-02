import { describe, expect, it } from 'vitest';

import {
  fromLabel,
  getDoneTasks,
  groupOpenTasks,
  groupTasks,
  moveOptions,
  moveToDayPatch,
  subtaskProgress,
  subtasksOf,
  UPCOMING_VISIBLE,
} from '~/components/tasks/task-time';

import { makeTaskListItem } from '../../fixtures';

const now = new Date(2026, 9, 7, 12, 0);

function at(day: number, hour = 0, minute = 0) {
  return new Date(2026, 9, day, hour, minute).toISOString();
}

describe('groupTasks', () => {
  it('splits open tasks into carried over, today and upcoming', () => {
    const sections = groupTasks(
      [
        makeTaskListItem('old', { dueAt: at(5) }),
        makeTaskListItem('later-today', { dueAt: at(7, 18) }),
        makeTaskListItem('early-today', { dueAt: at(7, 8) }),
        makeTaskListItem('tomorrow', { dueAt: at(8) }),
        makeTaskListItem('inbox'),
      ],
      now,
    );
    expect(sections.carriedOver.map((task) => task.id)).toEqual(['old']);
    expect(sections.today.map((task) => task.id)).toEqual(['early-today', 'later-today']);
    expect(sections.upcoming.map((task) => task.id)).toEqual(['tomorrow']);
    expect(sections.moreThisWeek).toBe(0);
  });

  it('caps upcoming, counts the rest of the week, and hides what is further out', () => {
    const week = Array.from({ length: UPCOMING_VISIBLE + 2 }, (_, index) =>
      makeTaskListItem(`w${index}`, { dueAt: at(8 + (index % 4)) }),
    );
    const sections = groupTasks([...week, makeTaskListItem('far', { dueAt: at(30) })], now);
    expect(sections.upcoming).toHaveLength(UPCOMING_VISIBLE);
    expect(sections.moreThisWeek).toBe(2);
    expect(sections.upcoming.some((task) => task.id === 'far')).toBe(false);
  });

  it('uses the start of a time block as its day', () => {
    const sections = groupTasks(
      [makeTaskListItem('block', { startAt: at(7, 10), endAt: at(7, 11, 30) })],
      now,
    );
    expect(sections.today).toHaveLength(1);
  });

  it('counts tasks finished today so an empty Today reads as done', () => {
    const sections = groupTasks(
      [
        makeTaskListItem('done', {
          dueAt: at(7, 9),
          status: 'completed',
          completedAt: at(7, 10),
        }),
        makeTaskListItem('done-yesterday', {
          dueAt: at(6),
          status: 'completed',
          completedAt: at(6, 10),
        }),
      ],
      now,
    );
    expect(sections.today).toHaveLength(0);
    expect(sections.doneToday).toBe(1);
  });
});

describe('fromLabel', () => {
  it('names where a carried-over task came from', () => {
    expect(fromLabel({ startAt: null, dueAt: at(6) }, now)).toBe('From yesterday');
    expect(fromLabel({ startAt: null, dueAt: at(5) }, now)).toBe('From Mon');
    expect(fromLabel({ startAt: null, dueAt: new Date(2026, 8, 28).toISOString() }, now)).toBe(
      'From Sep 28',
    );
  });
});

describe('moveOptions', () => {
  it('offers tomorrow, Saturday and next Monday', () => {
    const options = moveOptions(now);
    expect(options.map((option) => option.key)).toEqual(['tomorrow', 'saturday', 'nextMonday']);
    expect(options.map((option) => option.detail)).toEqual(['Thu', 'Oct 10', 'Oct 12']);
  });

  it('drops an option that lands on an earlier one', () => {
    const friday = new Date(2026, 9, 9, 12, 0);
    const keys = moveOptions(friday).map((option) => option.key);
    expect(keys).toEqual(['tomorrow', 'nextMonday']);
  });
});

describe('moveToDayPatch', () => {
  it('keeps the time of day and the block length', () => {
    const block = makeTaskListItem('block', { startAt: at(5, 10), endAt: at(5, 11, 30) });
    const slot = { startAt: at(9, 10), endAt: at(9, 11, 30), durationMinutes: 90 };
    expect(moveToDayPatch(block, new Date(2026, 9, 9))).toEqual({ ...slot, dueAt: null });
    expect(moveToDayPatch({ ...block, dueAt: at(20) }, new Date(2026, 9, 9))).toEqual({
      ...slot,
      dueAt: at(20),
    });
  });

  it('moves a deadline that is only the end of the block', () => {
    const block = makeTaskListItem('block', {
      startAt: at(5, 10),
      endAt: at(5, 11),
      dueAt: at(5, 11),
    });
    expect(moveToDayPatch(block, new Date(2026, 9, 9)).dueAt).toBe(at(9, 11));
  });

  it('keeps a day-only task day-only', () => {
    const task = makeTaskListItem('day', { dueAt: at(5) });
    expect(moveToDayPatch(task, new Date(2026, 9, 9))).toEqual({ dueAt: at(9) });
  });
});

describe('all tasks', () => {
  const parent = makeTaskListItem('parent', { createdAt: at(1) });
  const first = makeTaskListItem('first', {
    createdAt: at(2),
    parentTaskId: 'parent',
    status: 'completed',
  });
  const second = makeTaskListItem('second', { createdAt: at(3), parentTaskId: 'parent' });

  it('keeps what Today leaves out, and nothing twice', () => {
    const groups = groupOpenTasks(
      [
        makeTaskListItem('far', { dueAt: at(30) }),
        makeTaskListItem('old', { dueAt: at(5) }),
        parent,
        second,
      ],
      now,
    );
    expect(groups.map(({ key, tasks }) => [key, tasks.map((task) => task.id)])).toEqual([
      ['carried', ['old']],
      ['upcoming', ['far']],
      ['someday', ['parent']],
    ]);
  });

  it('lists done tasks newest first', () => {
    const done = (id: string, day: number) =>
      makeTaskListItem(id, { completedAt: at(day), status: 'completed' });
    expect(getDoneTasks([done('a', 1), done('b', 3), first, parent]).map(({ id }) => id)).toEqual([
      'b',
      'a',
    ]);
  });

  it('finds subtasks in the order they were added and counts the finished ones', () => {
    const tasks = [second, first, parent];
    expect(subtasksOf(tasks, 'parent').map((task) => task.id)).toEqual(['first', 'second']);
    expect(subtaskProgress(tasks).get('parent')).toEqual({ done: 1, total: 2 });
  });
});
