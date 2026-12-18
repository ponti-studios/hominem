import type { ProactivityOverview } from '@hominem/rpc/types';
import type { ReactNode } from 'react';

import { Button } from '~/components/ui/button';
import { cn } from '~/lib/utils';

import {
  formatRunTime,
  needsDecisionCount,
  runLabel,
  suggestionFor,
  type ApplyActionInput,
  type Evaluation,
  type Filter,
  type OverviewView,
} from './proactivity-dashboard-helpers';
import { ProactivitySuggestion } from './proactivity-suggestion';

function FilterTab({
  active,
  count,
  label,
  onClick,
}: {
  active: boolean;
  count: number;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={active}
      className={cn(
        '-mb-px border-b pb-3 font-mono text-[10px] tracking-[0.15em] uppercase transition-colors',
        active
          ? 'border-foreground text-foreground'
          : 'border-transparent text-muted-foreground hover:text-foreground/80',
      )}
      onClick={onClick}
      type="button"
    >
      {label} <span className="ml-1 text-muted-foreground">{count}</span>
    </button>
  );
}

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'finance', label: 'Finance' },
  { value: 'career', label: 'Career' },
];

export function FilterTabs({
  counts,
  filter,
  onFilter,
}: {
  counts: Record<Filter, number>;
  filter: Filter;
  onFilter: (filter: Filter) => void;
}) {
  return (
    <div className="mt-8 flex gap-7 border-b border-border">
      {FILTERS.map(({ value, label }) => (
        <FilterTab
          active={filter === value}
          count={counts[value]}
          key={value}
          label={label}
          onClick={() => onFilter(value)}
        />
      ))}
    </div>
  );
}

export function DashboardDescription({
  checked,
  needsCount,
}: {
  checked: string;
  needsCount: number;
}) {
  return (
    <>
      {needsCount > 0 ? (
        <>
          <span className="font-semibold text-foreground">{needsCount}</span>{' '}
          {needsCount === 1 ? 'needs' : 'need'} a decision.{' '}
        </>
      ) : (
        <span className="font-semibold text-foreground">Nothing needs you right now. </span>
      )}
      Checked {checked}.
    </>
  );
}

export function CapabilityNotice() {
  return (
    <p className="mt-6 flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-sm bg-muted px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
      <span className="font-mono text-[9.5px] tracking-[0.14em] uppercase">What I can do</span>
      <span>
        I can pause a goal, add a task and prepare a list of charges.{' '}
        <span className="font-medium text-foreground">
          I can&rsquo;t move money or cancel anything.
        </span>
      </span>
    </p>
  );
}

function SuggestionItem({
  busy,
  defaultOpen,
  evaluation,
  onApply,
  onUndo,
  overview,
  view,
}: {
  busy: boolean;
  defaultOpen: boolean;
  evaluation: Evaluation;
  onApply: (input: ApplyActionInput) => void;
  onUndo: (actionId: string) => void;
  overview: ProactivityOverview;
  view: OverviewView;
}) {
  const lastRun = overview.lastRun;
  if (!lastRun) return null;
  const { suggestion, state, actionId } = suggestionFor(evaluation, overview, view);
  const isProposal = evaluation.decision.kind === 'propose';

  return (
    <ProactivitySuggestion
      busy={busy}
      defaultOpen={defaultOpen}
      onApply={() =>
        onApply({
          goalId: evaluation.goalId,
          kind: isProposal ? 'task.create' : 'goal.pause',
          triggerId: lastRun.triggerId,
        })
      }
      onSnooze={() =>
        onApply({
          goalId: evaluation.goalId,
          kind: 'finding.snooze',
          triggerId: lastRun.triggerId,
        })
      }
      onUndo={actionId ? () => onUndo(actionId) : undefined}
      state={state}
      suggestion={suggestion}
    />
  );
}

function SuggestionGroup({
  children,
  count,
  labelId,
  title,
}: {
  children: ReactNode;
  count: number;
  labelId: string;
  title: string;
}) {
  return (
    <section aria-labelledby={labelId} className="mt-6">
      <div className="flex items-baseline justify-between border-b border-border pb-2.5 font-mono text-[10px] tracking-[0.17em] text-muted-foreground uppercase">
        <span id={labelId}>{title}</span>
        <span>{count}</span>
      </div>
      {children}
    </section>
  );
}

export function FindingsList({
  busy,
  checking,
  onApply,
  onCheck,
  onUndo,
  overview,
  view,
}: {
  busy: boolean;
  checking: boolean;
  onApply: (input: ApplyActionInput) => void;
  onCheck: () => void;
  onUndo: (actionId: string) => void;
  overview: ProactivityOverview;
  view: OverviewView;
}) {
  const lastRun = overview.lastRun;
  if (!lastRun) {
    return (
      <div className="py-14">
        <h2 className="text-xl font-semibold tracking-[-0.015em]">Nothing checked yet.</h2>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          Your goals are ready. Run a check and I&rsquo;ll only come back if something needs you.
        </p>
        <Button className="mt-4" disabled={checking} onClick={onCheck} size="sm">
          {checking ? 'Checking…' : 'Check now'}
        </Button>
      </div>
    );
  }
  if (view.proposing.length === 0 && view.waiting.length === 0) {
    return (
      <div className="py-14">
        <h2 className="text-xl font-semibold tracking-[-0.015em]">Nothing needs you.</h2>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          Everything you asked me to watch is handled or quietly on track. I&rsquo;ll come back when
          something changes.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-2">
      {view.proposing.length > 0 ? (
        <SuggestionGroup
          count={needsDecisionCount(view.proposing, overview.actions)}
          labelId="needs-label"
          title="Needs you"
        >
          {view.proposing.map((evaluation, index) => (
            <SuggestionItem
              busy={busy}
              defaultOpen={index === 0}
              evaluation={evaluation}
              key={evaluation.goalId}
              onApply={onApply}
              onUndo={onUndo}
              overview={overview}
              view={view}
            />
          ))}
        </SuggestionGroup>
      ) : null}

      {view.waiting.length > 0 ? (
        <section aria-labelledby="waiting-label" className="mt-10">
          <div className="flex items-baseline justify-between border-b border-border pb-2.5 font-mono text-[10px] tracking-[0.17em] text-muted-foreground uppercase">
            <span id="waiting-label">Waiting</span>
            <span>{view.waiting.length}</span>
          </div>
          {view.waiting.map((evaluation, index) => (
            <SuggestionItem
              busy={busy}
              defaultOpen={index + view.proposing.length === 0}
              evaluation={evaluation}
              key={evaluation.goalId}
              onApply={onApply}
              onUndo={onUndo}
              overview={overview}
              view={view}
            />
          ))}
        </section>
      ) : null}
    </div>
  );
}

export function ProactivityFooter({ overview }: { overview: ProactivityOverview }) {
  const lastRun = overview.lastRun;
  const evaluations = lastRun?.evaluations ?? [];
  return (
    <p className="mt-12 border-t border-border pt-4 font-mono text-[10.5px] leading-relaxed tracking-[0.03em] text-muted-foreground">
      {lastRun ? (
        <>
          Checked {formatRunTime.format(new Date(lastRun.processedAt))} ·{' '}
          {runLabel(lastRun.triggerId)} · {evaluations.length} goals evaluated
          <br />
        </>
      ) : null}
      Every action is reversible and recorded against the finding that offered it.
    </p>
  );
}
