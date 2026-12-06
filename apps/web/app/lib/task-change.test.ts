import { describe, expect, it } from 'vitest';

import { describeChange, failureMessage, listSuggestions } from './task-change';

type Change = Parameters<typeof describeChange>[0];

const task: Change['task'] = {
  id: 'id',
  ownerUserId: 'owner',
  title: 'Call Mum',
  description: null,
  parentTaskId: null,
  status: 'pending',
  priority: 'medium',
  dueAt: null,
  durationMinutes: null,
  schedulingWindowStartAt: null,
  schedulingWindowEndAt: null,
  scheduledStartAt: null,
  scheduledEndAt: null,
  timeZone: null,
  location: null,
  completedAt: null,
  createdAt: '2026-12-06T00:00:00.000Z',
  updatedAt: '2026-12-06T00:00:00.000Z',
  deletedAt: null,
  artifactType: 'task',
};

describe('describeChange', () => {
  it('lists only what is different', () => {
    const lines = describeChange({
      kind: 'updated',
      before: task,
      task: { ...task, priority: 'high' },
      undo: { type: 'delete', id: 'x' },
    });
    expect(lines).toEqual([{ what: 'Call Mum · Priority', from: 'medium', to: 'high' }]);
  });
});

describe('listSuggestions', () => {
  it('only offers task actions for tasks that exist', () => {
    expect(listSuggestions([])).toEqual(['add buy stamps tomorrow', 'what’s due this week?']);
    expect(listSuggestions(['A', 'B', 'C'])).toHaveLength(5);
  });
});

describe('failureMessage', () => {
  const failure = (status: number, body: string) => Object.assign(new Error(body), { status });

  it('shows the sentence from a refusal', () => {
    expect(failureMessage(failure(429, '{"message":"AI limit reached"}'))).toBe('AI limit reached');
  });

  it('never shows a server error body or an unreadable one', () => {
    const generic = 'That didn’t go through.';
    expect(failureMessage(failure(500, '{"message":"Provider returned error"}'))).toBe(generic);
    expect(failureMessage(failure(404, '<html>nope</html>'))).toBe(generic);
    expect(failureMessage(new Error('Failed to fetch'))).toBe(generic);
  });
});

describe('describeChange for a new slot', () => {
  it('lets the range speak for the length', () => {
    const after = {
      ...task,
      durationMinutes: 30,
      scheduledStartAt: '2026-12-10T09:00:00.000Z',
      scheduledEndAt: '2026-12-10T09:30:00.000Z',
    };
    const lines = describeChange({
      kind: 'updated',
      task: after,
      before: { ...task, durationMinutes: 30 },
      undo: { type: 'update', id: task.id, patch: {} },
    });
    expect(lines.map((line) => line.what)).toEqual(['Call Mum · Scheduled']);
  });
});
