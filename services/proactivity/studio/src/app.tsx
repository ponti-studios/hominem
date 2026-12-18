import { useEffect, useMemo, useState } from 'react';

import {
  acceptProposal,
  clearPreference,
  fetchStudio,
  injectShock,
  resetStudio,
  runEvent,
  setActionStatus,
  setPreference,
} from './api';
import { Feed } from './components/feed';
import { Inspector, type InspectTab } from './components/inspector';
import { Rail } from './components/rail';
import { SidePanel } from './components/side-panel';
import { Topbar } from './components/topbar';
import { WeekStrip } from './components/week-strip';
import { formatDateLong, IconPlay, IconRefresh, plural } from './format';
import type { StudioResult, StudioView } from './types';

type StudioState = {
  setView: (view: StudioView) => void;
  setSelectedDay: (day: number) => void;
  setGoalFilter: (goalId: string | null) => void;
  setInspect: (inspect: { resultId: string; tab: InspectTab } | null) => void;
  setRunningEventId: (id: string | null) => void;
  setProgress: (progress: { done: number; total: number; label: string } | null) => void;
  setInjecting: (id: string | null) => void;
  setRerunning: (rerunning: boolean) => void;
  setBusy: (busy: boolean) => void;
  setError: (error: string | null) => void;
  setToast: (toast: string | null) => void;
};

type StudioData = ReturnType<typeof deriveStudioData>;

export function App() {
  const [view, setView] = useState<StudioView | null>(null);
  const [selectedDay, setSelectedDay] = useState(3);
  const [goalFilter, setGoalFilter] = useState<string | null>(null);
  const [inspect, setInspect] = useState<{ resultId: string; tab: InspectTab } | null>(null);
  const [runningEventId, setRunningEventId] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(
    null,
  );
  const [injecting, setInjecting] = useState<string | null>(null);
  const [rerunning, setRerunning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchStudio()
      .then((next) => {
        if (cancelled) return;
        setView(next);
        setSelectedDay(next.storyDayIndex);
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setError(messageOf(loadError));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const dayEvents = useMemo(
    () => selectDayEvents(view, selectedDay, goalFilter),
    [view, selectedDay, goalFilter],
  );

  const day = view?.days[selectedDay];
  if (!view || !day) return <LoadingScreen error={error} />;

  const state: StudioState = {
    setView,
    setSelectedDay,
    setGoalFilter,
    setInspect,
    setRunningEventId,
    setProgress,
    setInjecting,
    setRerunning,
    setBusy,
    setError,
    setToast,
  };
  const data = deriveStudioData(view, selectedDay, goalFilter, inspect, dayEvents);
  const refresh = (action: () => Promise<StudioView>, success?: string) =>
    runRefresh(state, action, success);

  return (
    <StudioPage
      view={view}
      day={day}
      data={data}
      state={state}
      dayEvents={dayEvents}
      selectedDay={selectedDay}
      goalFilter={goalFilter}
      inspect={inspect}
      runningEventId={runningEventId}
      progress={progress}
      injecting={injecting}
      rerunning={rerunning}
      running={Boolean(progress) || busy}
      error={error}
      toast={toast}
      onToday={() => selectToday(state, view)}
      onNavigate={scrollToSection}
      onRunDay={() => runDayAction(state, dayEvents, day)}
      onRunWeek={() => runWeekAction(state, view)}
      onRefresh={refresh}
      onRunEvent={(eventId) => runSingleEvent(state, eventId)}
      onInject={(presetId) => injectAction(state, presetId)}
      onAccept={(result) => acceptAction(state, result)}
      onResume={(goalId) => resumeAction(state, goalId)}
      onRerun={(result) => rerunAction(state, result)}
      onReset={() => resetAction(state)}
    />
  );
}

function StudioPage({
  view,
  day,
  data,
  state,
  dayEvents,
  selectedDay,
  goalFilter,
  inspect,
  runningEventId,
  progress,
  injecting,
  rerunning,
  running,
  error,
  toast,
  onToday,
  onNavigate,
  onRunDay,
  onRunWeek,
  onRefresh,
  onRunEvent,
  onInject,
  onAccept,
  onResume,
  onRerun,
  onReset,
}: {
  view: StudioView;
  day: StudioView['days'][number];
  data: StudioData;
  state: StudioState;
  dayEvents: StudioView['events'];
  selectedDay: number;
  goalFilter: string | null;
  inspect: { resultId: string; tab: InspectTab } | null;
  runningEventId: string | null;
  progress: { done: number; total: number; label: string } | null;
  injecting: string | null;
  rerunning: boolean;
  running: boolean;
  error: string | null;
  toast: string | null;
  onToday: () => void;
  onNavigate: (target: 'plan' | 'ledger') => void;
  onRunDay: () => void;
  onRunWeek: () => void;
  onRefresh: (action: () => Promise<StudioView>, success?: string) => void;
  onRunEvent: (eventId: string) => void;
  onInject: (presetId: string) => void;
  onAccept: (result: StudioResult) => void;
  onResume: (goalId: string) => void;
  onRerun: (result: StudioResult) => void;
  onReset: () => void;
}) {
  return (
    <>
      <Topbar view={view} onToday={onToday} onNavigate={onNavigate} />
      {error ? <ErrorBanner error={error} onDismiss={() => state.setError(null)} /> : null}
      <div className="shell">
        <Rail
          view={view}
          selectedDay={selectedDay}
          selectedGoal={goalFilter}
          onSelectDay={state.setSelectedDay}
          onSelectGoal={state.setGoalFilter}
          onToggleAction={(id, status) => onRefresh(() => setActionStatus(id, status))}
          onResume={onResume}
        />
        <main className="main">
          <div className="mobile-week">
            <p className="eyebrow">This week</p>
            <WeekStrip days={view.days} selected={selectedDay} onSelect={state.setSelectedDay} />
          </div>
          <Hero
            view={view}
            day={day}
            data={data}
            selectedGoal={goalFilter}
            running={running}
            progress={progress}
            onRunDay={onRunDay}
            onRunWeek={onRunWeek}
            onClearGoal={() => state.setGoalFilter(null)}
          />
          <Feed
            view={view}
            events={dayEvents}
            goalFilter={goalFilter}
            runningEventId={runningEventId}
            onRun={onRunEvent}
            onInspect={(result, tab = 'decision') => state.setInspect({ resultId: result.id, tab })}
            onAccept={onAccept}
            onSnooze={(goalId) =>
              onRefresh(() => setPreference(goalId, 'snooze', 3), 'Held for three days.')
            }
            onResume={onResume}
          />
          <Footer view={view} />
        </main>
        <SidePanel
          view={view}
          injecting={injecting}
          disabled={running}
          onInject={onInject}
          onReset={onReset}
        />
      </div>
      <InspectorOverlay
        data={data}
        inspect={inspect}
        rerunning={rerunning}
        onClose={() => state.setInspect(null)}
        onRerun={onRerun}
        onAccept={onAccept}
        onResume={onResume}
        onRefresh={onRefresh}
      />
      {toast ? (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      ) : null}
    </>
  );
}

function LoadingScreen({ error }: { error: string | null }) {
  return (
    <div className="loading">
      <span className="brand">hominem</span>
      <p>{error ?? 'Opening the week…'}</p>
      {error ? (
        <button type="button" className="btn" onClick={() => window.location.reload()}>
          Try again
        </button>
      ) : null}
    </div>
  );
}

function ErrorBanner({ error, onDismiss }: { error: string; onDismiss: () => void }) {
  return (
    <div className="error-banner" role="alert">
      <span>{error}</span>
      <button type="button" onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  );
}

function Hero({
  view,
  day,
  data,
  selectedGoal,
  running,
  progress,
  onRunDay,
  onRunWeek,
  onClearGoal,
}: {
  view: StudioView;
  day: StudioView['days'][number];
  data: StudioData;
  selectedGoal: string | null;
  running: boolean;
  progress: { done: number; total: number; label: string } | null;
  onRunDay: () => void;
  onRunWeek: () => void;
  onClearGoal: () => void;
}) {
  const filteredGoal = selectedGoal
    ? view.goals.find((goal) => goal.id === selectedGoal)
    : undefined;
  return (
    <header className="hero">
      <div className="hero-meta">
        <span>{formatDateLong(day.date)}</span>
        <span className="hero-week">Week of {view.weekLabel}</span>
      </div>
      <h1>{data.headline}</h1>
      <p className="hero-sub">{data.sub}</p>
      {selectedGoal ? (
        <div className="filter-chip">
          <span>Showing {filteredGoal?.title ?? 'one goal'}</span>
          <button type="button" onClick={onClearGoal}>
            Clear filter
          </button>
        </div>
      ) : null}
      <HeroActions
        day={day}
        pending={data.pending}
        weekPending={data.weekPending}
        running={running}
        onRunDay={onRunDay}
        onRunWeek={onRunWeek}
      />
      {progress ? <ProgressBar progress={progress} /> : null}
    </header>
  );
}

function HeroActions({
  day,
  pending,
  weekPending,
  running,
  onRunDay,
  onRunWeek,
}: {
  day: StudioView['days'][number];
  pending: number;
  weekPending: number;
  running: boolean;
  onRunDay: () => void;
  onRunWeek: () => void;
}) {
  const dayLabel =
    pending === 0 ? 'Everything checked' : day.isFuture ? 'Run ahead' : 'Run the checks';
  return (
    <div className="hero-actions">
      <button
        type="button"
        className="btn"
        onClick={onRunDay}
        disabled={pending === 0 || running}
        title="Runs a live check for each affected goal on this day."
      >
        <IconPlay size={12} />
        {dayLabel}
      </button>
      <button
        type="button"
        className="btn secondary"
        onClick={onRunWeek}
        disabled={weekPending === 0 || running}
        title="Runs the remaining checks in order. Each affected goal is a live model call."
      >
        <IconRefresh size={12} />
        Play the week
      </button>
    </div>
  );
}

function ProgressBar({ progress }: { progress: { done: number; total: number; label: string } }) {
  const width = progress.total === 0 ? 0 : (progress.done / progress.total) * 100;
  return (
    <div className="progress" aria-live="polite">
      <span>
        {progress.label} · {progress.done}/{progress.total}
      </span>
      <div className="progress-track">
        <i style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

function Footer({ view }: { view: StudioView }) {
  return (
    <footer className="page-foot">
      <span>{view.owner.name} · synthetic week</span>
      <span>
        {view.stats.checks} checks · {view.stats.modelCalls} live model calls
      </span>
    </footer>
  );
}

function InspectorOverlay({
  data,
  inspect,
  rerunning,
  onClose,
  onRerun,
  onAccept,
  onResume,
  onRefresh,
}: {
  data: StudioData;
  inspect: { resultId: string; tab: InspectTab } | null;
  rerunning: boolean;
  onClose: () => void;
  onRerun: (result: StudioResult) => void;
  onAccept: (result: StudioResult) => void;
  onResume: (goalId: string) => void;
  onRefresh: (action: () => Promise<StudioView>, success?: string) => void;
}) {
  const { inspectResult, inspectEvent } = data;
  if (!inspectResult || !inspectEvent || !inspect) return null;
  return (
    <Inspector
      result={inspectResult}
      event={inspectEvent}
      actioned={data.inspectedActioned}
      rerunning={rerunning}
      initialTab={inspect.tab}
      onClose={onClose}
      onRerun={() => onRerun(inspectResult)}
      onAccept={() => onAccept(inspectResult)}
      onSnooze={() =>
        onRefresh(() => setPreference(inspectResult.goalId, 'snooze', 3), 'Held for three days.')
      }
      onResume={() => onResume(inspectResult.goalId)}
    />
  );
}

function selectDayEvents(
  view: StudioView | null,
  selectedDay: number,
  goalFilter: string | null,
): StudioView['events'] {
  if (!view) return [];
  return view.events.filter(
    (event) =>
      event.dayIndex === selectedDay && (!goalFilter || event.goalIds.includes(goalFilter)),
  );
}

function deriveStudioData(
  view: StudioView,
  selectedDay: number,
  goalFilter: string | null,
  inspect: { resultId: string; tab: InspectTab } | null,
  dayEvents: StudioView['events'],
) {
  const dayResults = dayEvents.flatMap((event) =>
    event.results.filter((result) => !goalFilter || result.goalId === goalFilter),
  );
  const actionedKeys = new Set(view.actions.map((action) => `${action.eventId}:${action.goalId}`));
  const proposals = dayResults.filter(
    (result) =>
      result.decision.kind === 'propose' &&
      !result.held &&
      !actionedKeys.has(`${result.eventId}:${result.goalId}`),
  );
  const held = dayResults.filter((result) => result.held);
  const avoided = dayResults.filter(
    (result) => result.decision.kind === 'defer' || result.decision.kind === 'quiet',
  ).length;
  const pending = dayEvents.filter(
    (event) => event.status === 'pending' || event.status === 'error',
  ).length;
  const checked = dayResults.length;
  const weekPending = view.events.filter(
    (event) => event.status === 'pending' || event.status === 'error',
  ).length;
  const inspectResult = inspect ? findResult(view, inspect.resultId) : null;
  const inspectEvent = inspectResult
    ? (view.events.find((event) => event.id === inspectResult.eventId) ?? null)
    : null;
  const inspectedActioned = Boolean(
    inspectResult &&
    view.actions.some(
      (action) =>
        action.status === 'open' &&
        action.eventId === inspectResult.eventId &&
        action.goalId === inspectResult.goalId,
    ),
  );
  const day = view.days[selectedDay];
  if (!day) {
    throw new Error(`Missing studio day ${selectedDay}.`);
  }
  return {
    headline: buildHeadline({ checked, proposals: proposals.length, pending, day }),
    sub: buildSub({
      checked,
      proposals: proposals.length,
      pending,
      avoided,
      held: held.length,
      day,
    }),
    pending,
    weekPending,
    inspectResult,
    inspectEvent,
    inspectedActioned,
  };
}

function runRefresh(
  state: StudioState,
  action: () => Promise<StudioView>,
  success?: string,
): Promise<void> {
  return (async () => {
    state.setBusy(true);
    state.setError(null);
    try {
      state.setView(await action());
      if (success) state.setToast(success);
    } catch (actionError) {
      state.setError(messageOf(actionError));
    } finally {
      state.setBusy(false);
    }
  })();
}

async function runSingleEvent(state: StudioState, eventId: string): Promise<void> {
  state.setRunningEventId(eventId);
  state.setError(null);
  try {
    state.setView(await runEvent(eventId));
  } catch (runError) {
    state.setError(messageOf(runError));
  } finally {
    state.setRunningEventId(null);
  }
}

async function runDayAction(
  state: StudioState,
  dayEvents: StudioView['events'],
  day: StudioView['days'][number],
): Promise<void> {
  const queue = dayEvents.filter((event) => event.status === 'pending' || event.status === 'error');
  if (queue.length === 0) return;
  await runQueueAction(
    state,
    queue.map((event) => event.id),
    day.isFuture ? 'Running ahead' : 'Checking the day',
  );
}

async function runWeekAction(state: StudioState, view: StudioView): Promise<void> {
  const queue = view.events
    .filter((event) => event.status === 'pending' || event.status === 'error')
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  if (queue.length === 0) return;
  await runQueueAction(
    state,
    queue.map((event) => event.id),
    'Playing the week',
  );
  state.setSelectedDay(view.storyDayIndex);
}

async function runQueueAction(state: StudioState, ids: string[], label: string): Promise<void> {
  state.setError(null);
  state.setProgress({ done: 0, total: ids.length, label });
  try {
    await runQueueAt(state, ids, 0, label);
    state.setProgress({ done: ids.length, total: ids.length, label });
    state.setToast(`${ids.length} ${plural(ids.length, 'check')} complete.`);
  } catch (runError) {
    state.setError(messageOf(runError));
  } finally {
    state.setRunningEventId(null);
    window.setTimeout(() => state.setProgress(null), 400);
  }
}

async function runQueueAt(
  state: StudioState,
  ids: string[],
  index: number,
  label: string,
): Promise<void> {
  if (index >= ids.length) return;
  const id = ids[index];
  if (!id) return;
  state.setRunningEventId(id);
  state.setProgress({ done: index, total: ids.length, label });
  const next = await runEvent(id);
  state.setView(next);
  await runQueueAt(state, ids, index + 1, label);
}

async function injectAction(state: StudioState, presetId: string): Promise<void> {
  state.setInjecting(presetId);
  state.setError(null);
  try {
    const result = await injectShock(presetId);
    state.setView(result.view);
    state.setSelectedDay(result.view.storyDayIndex);
    state.setGoalFilter(null);
    const injected = result.view.events.find((event) => event.id === result.eventId);
    const first = injected?.results[0];
    if (first) state.setInspect({ resultId: first.id, tab: 'decision' });
    state.setToast('Injected. The engine just decided.');
  } catch (injectError) {
    state.setError(messageOf(injectError));
  } finally {
    state.setInjecting(null);
  }
}

async function acceptAction(state: StudioState, result: StudioResult): Promise<void> {
  state.setBusy(true);
  state.setError(null);
  try {
    const next = await acceptProposal(result.id);
    state.setView(next.view);
    state.setToast('Added to your plan.');
  } catch (acceptError) {
    state.setError(messageOf(acceptError));
  } finally {
    state.setBusy(false);
  }
}

async function resumeAction(state: StudioState, goalId: string): Promise<void> {
  await runRefresh(state, () => clearPreference(goalId), 'Delivery resumed.');
}

async function rerunAction(state: StudioState, result: StudioResult): Promise<void> {
  state.setRerunning(true);
  state.setError(null);
  try {
    state.setView(await runEvent(result.eventId, true));
    state.setToast('Fresh run complete.');
  } catch (runError) {
    state.setError(messageOf(runError));
  } finally {
    state.setRerunning(false);
  }
}

async function resetAction(state: StudioState): Promise<void> {
  if (!window.confirm('Clear every run, preference, and plan item?')) return;
  state.setBusy(true);
  state.setError(null);
  try {
    const next = await resetStudio();
    state.setView(next);
    state.setSelectedDay(next.storyDayIndex);
    state.setGoalFilter(null);
    state.setInspect(null);
    state.setToast('The week is reset.');
  } catch (resetError) {
    state.setError(messageOf(resetError));
  } finally {
    state.setBusy(false);
  }
}

function selectToday(state: StudioState, view: StudioView): void {
  state.setSelectedDay(view.storyDayIndex);
  state.setGoalFilter(null);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function scrollToSection(target: 'plan' | 'ledger'): void {
  document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function findResult(view: StudioView, resultId: string): StudioResult | null {
  for (const event of view.events) {
    const result = event.results.find((candidate) => candidate.id === resultId);
    if (result) return result;
  }
  return null;
}

function buildHeadline(input: {
  checked: number;
  proposals: number;
  pending: number;
  day: StudioView['days'][number];
}): string {
  if (input.checked === 0 && input.day.isFuture) return 'Nothing has landed yet.';
  if (input.checked === 0) return input.pending > 0 ? 'Nothing checked yet.' : 'A quiet day.';
  if (input.proposals === 0) return 'Nothing needs you.';
  if (input.proposals === 1) return 'One thing needs you.';
  const count = numberWord(input.proposals);
  return `${count[0]?.toUpperCase() ?? ''}${count.slice(1)} things need you.`;
}

function buildSub(input: {
  checked: number;
  proposals: number;
  pending: number;
  avoided: number;
  held: number;
  day: StudioView['days'][number];
}): string {
  if (input.checked === 0 && input.day.isFuture) {
    return input.pending > 0
      ? `${input.pending} upcoming ${plural(input.pending, 'signal')}. You can run ahead.`
      : 'No signals are scheduled for this day.';
  }
  if (input.checked === 0) {
    return input.pending > 0
      ? `${input.pending} ${plural(input.pending, 'signal')} ${input.pending === 1 ? 'is' : 'are'} waiting for a check.`
      : 'No signals landed on this day.';
  }
  const parts = [
    `${input.checked} ${plural(input.checked, 'check')} across the day.`,
    input.avoided > 0 ? `${input.avoided} ${plural(input.avoided, 'message')} withheld.` : '',
    input.held > 0 ? `${input.held} held by you.` : '',
    input.pending > 0 ? `${input.pending} still to check.` : '',
  ];
  return parts.filter(Boolean).join(' ');
}

function numberWord(value: number): string {
  return (
    ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][
      value
    ] ?? String(value)
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}
