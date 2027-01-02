import type {
  PreparedCharge,
  SuggestionAction,
  SuggestionDecision,
  SuggestionsOverview,
} from '~/services/proactivity/proactivity-schema';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

type Proposal = Extract<SuggestionDecision, { kind: 'propose' }>;
type Deferral = Extract<SuggestionDecision, { kind: 'defer' }>;
type Quiet = Extract<SuggestionDecision, { kind: 'quiet' }>;

interface FindingBase {
  goalId: string;
  goalTitle: string;
  triggerId: string;
  reason: string;
  /** What was done about this finding and can still be undone. */
  action: SuggestionAction | null;
  expiredSnoozeId: string | undefined;
}

/** What one goal's latest check came to, and what the person has done about it. */
export type Finding = FindingBase &
  (
    | {
        kind: 'propose';
        summary: Proposal['summary'];
        nextStep: Proposal['nextStep'];
        charges: PreparedCharge[];
      }
    | { kind: 'defer'; nextCheckAt: Deferral['reevaluateAt'] }
    | { kind: Quiet['kind'] }
  );

export interface SuggestionsView {
  checkedAt: string | null;
  findings: Finding[];
  /** Suggestions still waiting for an answer. */
  open: Finding[];
  waiting: Finding[];
  /** Findings that were acted on, the latest first. */
  handled: Finding[];
  paused: { id: string; title: string }[];
}

const isExpiredSnooze = (action: SuggestionAction, now: number) =>
  action.kind === 'finding.snooze' && (!action.until || Date.parse(action.until) <= now);

export function buildSuggestions(overview: SuggestionsOverview, now = Date.now()): SuggestionsView {
  const goals = new Map(overview.goals.map((goal) => [goal.id, goal]));
  const run = overview.lastRun;
  const applied = overview.actions.filter((action) => action.status === 'applied');

  const findings = (run?.evaluations ?? []).map(({ decision, goalId }): Finding => {
    const goal = goals.get(goalId);
    const mine = applied.filter((action) => action.goalId === goalId);
    const current = mine.filter((action) => !isExpiredSnooze(action, now));
    const base: FindingBase = {
      goalId,
      goalTitle: goal?.title ?? 'Goal',
      triggerId: run?.triggerId ?? '',
      reason: decision.reason,
      // Adding the task or pausing the goal settles a finding, even one that was also snoozed.
      action: current.find((action) => action.kind !== 'finding.snooze') ?? current[0] ?? null,
      expiredSnoozeId: mine.find((action) => isExpiredSnooze(action, now))?.id,
    };
    switch (decision.kind) {
      case 'propose':
        return {
          ...base,
          kind: 'propose',
          summary: decision.summary,
          nextStep: decision.nextStep,
          charges: goal?.domains.includes('finance') ? overview.preparedCharges : [],
        };
      case 'defer':
        return { ...base, kind: 'defer', nextCheckAt: decision.reevaluateAt };
      case 'quiet':
        return { ...base, kind: 'quiet' };
    }
  });

  const unanswered = findings.filter((finding) => finding.action === null);
  const pausedHere = new Set(
    applied.filter((action) => action.kind === 'goal.pause').map((action) => action.goalId),
  );
  return {
    checkedAt: run?.processedAt ?? null,
    findings,
    open: unanswered.filter((finding) => finding.kind === 'propose'),
    waiting: unanswered.filter((finding) => finding.kind === 'defer'),
    handled: findings
      .filter((finding) => finding.action !== null)
      .sort((a, b) => (b.action?.appliedAt ?? '').localeCompare(a.action?.appliedAt ?? '')),
    paused: overview.goals.filter((goal) => goal.status === 'paused' && !pausedHere.has(goal.id)),
  };
}

const dayFormat = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' });

function formatDay(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : dayFormat.format(date);
}

export function actionTitle(action: SuggestionAction) {
  switch (action.kind) {
    case 'task.create':
      return 'Task added';
    case 'goal.pause':
      return 'Goal paused';
    case 'finding.snooze': {
      const until = action.until ? formatDay(action.until) : null;
      return until ? `Snoozed until ${until}` : 'Snoozed';
    }
  }
}

export function findingStatus(finding: Finding) {
  if (finding.action) {
    return actionTitle(finding.action);
  }
  switch (finding.kind) {
    case 'propose':
      return 'Needs you';
    case 'defer':
      return 'Waiting';
    case 'quiet':
      return 'On track';
  }
}

export function checkedLabel(iso: string, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(iso)) / MINUTE_MS);
  if (!Number.isFinite(minutes) || minutes < 1) {
    return 'Checked just now';
  }
  if (minutes < 60) {
    return `Checked ${minutes} min ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `Checked ${hours} hr ago`;
  }
  return `Checked ${formatDay(iso)}`;
}

/** When the API makes a new task due: 9:00 UTC the day after it is added. */
export function suggestedDueDate(now = Date.now()) {
  const due = new Date(now + DAY_MS);
  due.setUTCHours(9, 0, 0, 0);
  return due;
}

export const totalCharged = (charges: PreparedCharge[]) =>
  charges.reduce((sum, charge) => sum + charge.amount, 0);
