import { describe, expect, it } from 'vitest';

import {
  actionTitle,
  buildSuggestions,
  checkedLabel,
  suggestedDueDate,
} from '~/components/suggestions/suggestions-model';

import { overview, suggestionAction } from '../../fixtures/suggestions';

const now = Date.parse('2027-01-02T12:00:00.000Z');
const ids = (findings: { goalId: string }[]) => findings.map((finding) => finding.goalId);

describe('suggestions model', () => {
  it('separates what needs an answer from what is waiting and on track', () => {
    const view = buildSuggestions(overview, now);
    expect(ids(view.open)).toEqual(['goal-budget', 'goal-role']);
    expect(ids(view.waiting)).toEqual(['goal-runway']);
    expect(view.handled).toEqual([]);
    expect(view.findings).toHaveLength(4);
  });

  it('shows charges only with a money goal', () => {
    const [budget, role] = buildSuggestions(overview, now).open;
    expect(budget).toMatchObject({ charges: overview.preparedCharges });
    expect(role).toMatchObject({ charges: [] });
  });

  it('takes an answered suggestion off the stack, and puts it back once undone', () => {
    const applied = suggestionAction();
    const answered = buildSuggestions({ ...overview, actions: [applied] }, now);
    expect(ids(answered.open)).toEqual(['goal-role']);
    expect(ids(answered.handled)).toEqual(['goal-budget']);
    const undone = buildSuggestions(
      { ...overview, actions: [{ ...applied, status: 'undone' }] },
      now,
    );
    expect(ids(undone.open)).toEqual(['goal-budget', 'goal-role']);
  });

  it('brings a suggestion back when its snooze runs out', () => {
    const snooze = suggestionAction({
      kind: 'finding.snooze',
      taskId: null,
      until: '2027-01-02T11:00:00.000Z',
    });
    const over = buildSuggestions({ ...overview, actions: [snooze] }, now);
    expect(over.open[0]).toMatchObject({ expiredSnoozeId: 'action-1', goalId: 'goal-budget' });
    const still = buildSuggestions({ ...overview, actions: [snooze] }, now - 7_200_000);
    expect(ids(still.open)).toEqual(['goal-role']);
  });

  it('lists the latest answer first', () => {
    const view = buildSuggestions(
      {
        ...overview,
        actions: [
          suggestionAction(),
          suggestionAction({
            id: 'action-2',
            goalId: 'goal-runway',
            kind: 'goal.pause',
            taskId: null,
            appliedAt: '2027-01-01T11:00:00.000Z',
          }),
        ],
      },
      now,
    );
    expect(ids(view.handled)).toEqual(['goal-runway', 'goal-budget']);
  });

  it('lists goals paused before this check apart from those paused here', () => {
    const goals = overview.goals.map((goal) =>
      goal.id === 'goal-skills' || goal.id === 'goal-runway'
        ? { ...goal, status: 'paused' as const }
        : goal,
    );
    const pause = suggestionAction({ goalId: 'goal-runway', kind: 'goal.pause', taskId: null });
    expect(
      buildSuggestions({ ...overview, goals, actions: [pause] }, now).paused.map(({ id }) => id),
    ).toEqual(['goal-skills']);
  });

  it('has nothing to show before the first check', () => {
    expect(buildSuggestions({ ...overview, lastRun: null }, now)).toMatchObject({
      checkedAt: null,
      findings: [],
      open: [],
    });
  });

  it('labels times and answers', () => {
    expect(checkedLabel('2027-01-02T11:59:40.000Z', now)).toBe('Checked just now');
    expect(checkedLabel('2027-01-02T11:40:00.000Z', now)).toBe('Checked 20 min ago');
    expect(checkedLabel('2027-01-02T09:00:00.000Z', now)).toBe('Checked 3 hr ago');
    expect(checkedLabel('2026-12-29T12:00:00.000Z', now)).toBe('Checked Dec 29');
    expect(
      actionTitle(suggestionAction({ kind: 'finding.snooze', until: '2027-01-05T12:00:00.000Z' })),
    ).toBe('Snoozed until Jan 5');
    expect(suggestedDueDate(now).toISOString()).toBe('2027-01-03T09:00:00.000Z');
  });
});
