import { queryKeys } from '@hominem/rpc';
import type { ProactivityOverview } from '@hominem/rpc/types';

import type { SuggestionModel, SuggestionState } from './proactivity-suggestion';

export type Evaluation = NonNullable<ProactivityOverview['lastRun']>['evaluations'][number];
type Goal = ProactivityOverview['goals'][number];
type GoalDomains = Map<string, Set<Goal['domains'][number]>>;
export type Filter = 'all' | 'finance' | 'career';
export type ApplyActionInput = {
  goalId: string;
  kind: 'task.create' | 'goal.pause' | 'finding.snooze';
  triggerId: string;
};

export const OVERVIEW_KEY = queryKeys.proactivity.overview;
const DAY_MS = 86_400_000;

export const formatRunTime = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
});

function relativeTime(iso: string): string {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(minutes) || minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

export function runLabel(triggerId: string): string {
  if (triggerId.startsWith('scheduled-')) return 'scheduled pass';
  if (triggerId.startsWith('manual-')) return 'manual run';
  return 'run';
}

/** Mirrors the api's task due time so the review shows the real date. */
function nextMorning(): string {
  const due = new Date(Date.now() + DAY_MS);
  due.setUTCHours(9, 0, 0, 0);
  return due.toISOString();
}

function stateFor(evaluation: Evaluation, actions: ProactivityOverview['actions']) {
  const open = actions.filter(
    (action) => action.goalId === evaluation.goalId && action.status === 'applied',
  );
  const task = open.find((action) => action.kind === 'task.create');
  const paused = open.find((action) => action.kind === 'goal.pause');
  const snoozed = open.find(
    (action) =>
      action.kind === 'finding.snooze' && action.until && Date.parse(action.until) > Date.now(),
  );
  return { task, paused, snoozed, done: Boolean(task || paused) };
}

export function needsDecisionCount(
  evaluations: Evaluation[],
  actions: ProactivityOverview['actions'],
): number {
  return evaluations.filter((evaluation) => {
    if (evaluation.decision.kind !== 'propose') return false;
    const state = stateFor(evaluation, actions);
    return !state.done && !state.snoozed;
  }).length;
}

export type OverviewView = {
  evaluations: Evaluation[];
  proposing: Evaluation[];
  waiting: Evaluation[];
  counts: Record<Filter, number>;
  needsCount: number;
  goalById: Map<string, Goal>;
  goalDomains: GoalDomains;
  checked: string;
};

export function buildOverviewView(overview: ProactivityOverview, filter: Filter): OverviewView {
  const lastRun = overview.lastRun;
  const goalById = new Map(overview.goals.map((goal) => [goal.id, goal]));
  const goalDomains: GoalDomains = new Map(
    overview.goals.map((goal) => [goal.id, new Set(goal.domains)]),
  );
  const evaluations = lastRun?.evaluations ?? [];
  const visible = evaluations.filter((evaluation) => {
    if (evaluation.decision.kind === 'quiet') return false;
    if (filter === 'all') return true;
    return goalDomains.get(evaluation.goalId)?.has(filter) ?? false;
  });
  const proposing = visible.filter((evaluation) => evaluation.decision.kind === 'propose');
  const waiting = visible.filter((evaluation) => evaluation.decision.kind === 'defer');

  const needsCount = needsDecisionCount(evaluations, overview.actions);

  const counts = {
    all: evaluations.filter((evaluation) => evaluation.decision.kind !== 'quiet').length,
    finance: evaluations.filter(
      (evaluation) =>
        evaluation.decision.kind !== 'quiet' &&
        (goalDomains.get(evaluation.goalId)?.has('finance') ?? false),
    ).length,
    career: evaluations.filter(
      (evaluation) =>
        evaluation.decision.kind !== 'quiet' &&
        (goalDomains.get(evaluation.goalId)?.has('career') ?? false),
    ).length,
  };

  const checked = lastRun
    ? `${relativeTime(lastRun.processedAt)} · ${runLabel(lastRun.triggerId)}`
    : 'not yet';

  return {
    evaluations,
    proposing,
    waiting,
    counts,
    needsCount,
    goalById,
    goalDomains,
    checked,
  };
}

export function suggestionFor(
  evaluation: Evaluation,
  overview: ProactivityOverview,
  view: OverviewView,
): {
  suggestion: SuggestionModel;
  state: SuggestionState;
  actionId?: string;
} {
  const goal = view.goalById.get(evaluation.goalId);
  const decision = evaluation.decision;
  const isProposal = decision.kind === 'propose';
  const state = stateFor(evaluation, overview.actions);
  const action = state.task ?? state.paused ?? state.snoozed;

  return {
    actionId: action?.id,
    state: state.done
      ? 'applied'
      : state.snoozed
        ? 'snoozed'
        : isProposal
          ? 'needs-you'
          : 'waiting',
    suggestion: {
      goalTitle: goal?.title ?? 'Goal',
      summary: isProposal ? decision.summary : 'Nothing new to judge yet.',
      reason: decision.reason,
      review: isProposal
        ? { kind: 'task', title: decision.nextStep, dueAt: nextMorning() }
        : { kind: 'goal.pause' },
      preparedCharges:
        isProposal && goal && view.goalDomains.get(goal.id)?.has('finance')
          ? overview.preparedCharges
          : undefined,
      appliedLabel: state.task
        ? 'Done — added to your tasks, due tomorrow.'
        : state.paused
          ? 'Done — this goal is paused. Resume it anytime.'
          : undefined,
      snoozedUntil: state.snoozed?.until ?? undefined,
    },
  };
}
