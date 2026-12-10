import {
  formatDue,
  formatLength,
  formatSchedule,
  isDateOnly,
  isOverdue,
} from '@hominem/rpc/task-when';
import type { Task, TasksUpdateInput } from '@hominem/rpc/types';
import { DatePicker, Input, Label } from '@ponti-studios/ui/forms';
import { Button } from '@ponti-studios/ui/primitives';
import { CalendarClock, ChevronDown, Flag, MapPin, SignalHigh } from 'lucide-react';
import { useId, useState } from 'react';

import { toLocalInputValue } from '~/hooks/use-task-form-draft';
import { mapParsedBlockToDraftPatch, useTaskWhenParser } from '~/hooks/use-task-when-parser';
import { cn } from '~/lib/utils';

import { InlineText } from './inline-text';
import { PriorityPicker } from './priority-picker';

type Save = (patch: TasksUpdateInput) => Promise<boolean>;

const LENGTHS = [15, 30, 45, 60, 90, 120];

function toIso(local: string) {
  return new Date(local).toISOString();
}

/** A date field reports half-typed years (0002, 0020…) while you type; only real ones save. */
function isComplete(local: string) {
  return Number(local.slice(0, 4)) >= 2000;
}

function addMinutes(iso: string, minutes: number) {
  return new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();
}

function Row({
  icon,
  label,
  children,
  stack,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
  /** Put a wide control under its label on narrow screens. */
  stack?: boolean;
}) {
  return (
    <div
      className={cn(
        'grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3 px-4 py-2.5 sm:px-5',
        stack && 'max-sm:grid-cols-1 max-sm:gap-2',
      )}
    >
      <span className="flex items-center gap-2.5 text-sm text-muted-foreground [&>svg]:size-4">
        {icon}
        {label}
      </span>
      {children}
    </div>
  );
}

/** A property that reads as one line and opens its editor underneath. */
function ExpandingRow({
  icon,
  label,
  summary,
  empty,
  alert,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  summary: string | null;
  empty: string;
  alert?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div>
      <Row icon={icon} label={label}>
        <button
          aria-controls={panelId}
          aria-expanded={open}
          className="focus-visible:outline-ring -mx-2 flex min-h-8 items-center justify-between gap-3 rounded-md px-2 text-left text-sm transition-colors outline-none hover:bg-muted/40 focus-visible:outline-2"
          onClick={() => setOpen((current) => !current)}
          type="button"
        >
          <span
            className={cn(
              !summary && 'text-muted-foreground/70',
              alert && 'font-medium text-destructive-text',
            )}
          >
            {summary ?? empty}
          </span>
          <ChevronDown
            aria-hidden
            className={cn(
              'size-4 shrink-0 text-muted-foreground/60 transition-transform',
              open && 'rotate-180',
            )}
          />
        </button>
      </Row>
      {open ? (
        <div className="space-y-3 px-4 pt-1 pb-4 sm:pr-5 sm:pl-[10.75rem]" id={panelId}>
          {children}
        </div>
      ) : null}
    </div>
  );
}

function Choice({
  children,
  selected,
  onClick,
}: {
  children: React.ReactNode;
  selected?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      aria-pressed={selected}
      onClick={onClick}
      size="sm"
      type="button"
      variant={selected ? 'default' : 'outline'}
    >
      {children}
    </Button>
  );
}

function ScheduleRow({ task, save }: { task: Task; save: Save }) {
  const parser = useTaskWhenParser();
  const phraseId = useId();
  const startId = useId();
  const [phrase, setPhrase] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [startDraft, setStartDraft] = useState<string | null>(null);
  const start = task.scheduledStartAt;
  const length =
    start && task.scheduledEndAt
      ? Math.round((new Date(task.scheduledEndAt).getTime() - new Date(start).getTime()) / 60_000)
      : task.durationMinutes;
  const lengths = length && !LENGTHS.includes(length) ? [...LENGTHS, length] : LENGTHS;
  const summary = start
    ? formatSchedule(start, task.scheduledEndAt)
    : length
      ? `Not scheduled · takes ${formatLength(length)}`
      : null;

  function slot(from: string, minutes: number): TasksUpdateInput {
    return {
      scheduledStartAt: from,
      scheduledEndAt: addMinutes(from, minutes),
      durationMinutes: minutes,
    };
  }

  async function commitStart() {
    if (!startDraft || !isComplete(startDraft)) return setStartDraft(null);
    if (await save(slot(toIso(startDraft), length ?? 60))) {
      setStartDraft((current) => (current === startDraft ? null : current));
    }
  }

  async function applyPhrase() {
    const text = phrase.trim();
    if (!text || parser.isPending) return;
    setNote(null);
    try {
      const { block } = await parser.mutateAsync(text);
      const { patch, note: hint } = mapParsedBlockToDraftPatch(block);
      const minutes = Number(patch.durationMinutes) || null;
      const update: TasksUpdateInput = {
        ...(patch.scheduledStartAt && patch.scheduledEndAt
          ? {
              scheduledStartAt: toIso(patch.scheduledStartAt),
              scheduledEndAt: toIso(patch.scheduledEndAt),
            }
          : {}),
        ...(patch.dueAt ? { dueAt: toIso(patch.dueAt) } : {}),
        ...(minutes ? { durationMinutes: minutes } : {}),
        ...(patch.location && !task.location ? { location: patch.location } : {}),
      };
      if (Object.keys(update).length > 0 && (await save(update))) {
        setPhrase((current) => (current.trim() === text ? '' : current));
        setNote(patch.dueAt ? 'Set the due date.' : hint);
      } else {
        setNote(hint);
      }
    } catch {
      setNote("Couldn't read that. Try rephrasing, or pick a time below.");
    }
  }

  return (
    <ExpandingRow empty="Add a time" icon={<CalendarClock />} label="Scheduled" summary={summary}>
      <div className="flex flex-col gap-1.5">
        <Label className="sr-only" htmlFor={phraseId}>
          Describe when
        </Label>
        <Input
          disabled={parser.isPending}
          id={phraseId}
          onChange={(event) => setPhrase(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            void applyPhrase();
          }}
          placeholder="Type “tomorrow at 2pm for an hour” and press Enter"
          value={phrase}
        />
        {parser.isPending || note ? (
          <p className="text-sm text-muted-foreground" role="status">
            {parser.isPending ? 'Reading that…' : note}
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={startId}>Starts</Label>
        <Input
          id={startId}
          onBlur={() => {
            void commitStart();
          }}
          onChange={(event) => setStartDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
          type="datetime-local"
          value={startDraft ?? toLocalInputValue(start)}
        />
      </div>
      <div aria-label="Length" className="flex flex-wrap gap-1.5" role="group">
        {lengths.map((minutes) => (
          <Choice
            key={minutes}
            onClick={() => {
              void save(start ? slot(start, minutes) : { durationMinutes: minutes });
            }}
            selected={minutes === length}
          >
            {formatLength(minutes)}
          </Choice>
        ))}
      </div>
      {summary ? (
        <Button
          onClick={() => {
            void save({ scheduledStartAt: null, scheduledEndAt: null, durationMinutes: null });
          }}
          size="sm"
          type="button"
          variant="ghost"
        >
          Clear schedule
        </Button>
      ) : null}
    </ExpandingRow>
  );
}

function quickDays(now = new Date()) {
  const day = (offset: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  return [
    { label: 'Today', date: day(0) },
    { label: 'Tomorrow', date: day(1) },
    { label: 'Next Monday', date: day((8 - now.getDay()) % 7 || 7) },
  ];
}

function DueRow({ task, save, completed }: { task: Task; save: Save; completed: boolean }) {
  const timeId = useId();
  const [draft, setDraft] = useState<{ date: string; time: string } | null>(null);
  const local = toLocalInputValue(task.dueAt);
  const saved = {
    date: local.slice(0, 10),
    time: task.dueAt && !isDateOnly(new Date(task.dueAt)) ? local.slice(11) : '',
  };
  const shown = draft ?? saved;

  async function commit() {
    if (!draft) return;
    if (draft.date && !isComplete(draft.date)) return setDraft(null);
    const dueAt = draft.date ? toIso(`${draft.date}T${draft.time || '00:00'}`) : null;
    if (await save({ dueAt })) setDraft((current) => (current === draft ? null : current));
  }

  return (
    <ExpandingRow
      alert={Boolean(task.dueAt && !completed && isOverdue(task.dueAt))}
      empty="Add a due date"
      icon={<Flag />}
      label="Due"
      summary={task.dueAt ? formatDue(task.dueAt) : null}
    >
      <div className="flex flex-wrap gap-1.5">
        {quickDays().map(({ label, date }) => (
          <Choice
            key={label}
            onClick={() => {
              setDraft(null);
              void save({ dueAt: date.toISOString() });
            }}
            selected={saved.date === toLocalInputValue(date.toISOString()).slice(0, 10)}
          >
            {label}
          </Choice>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) void commit();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
              event.target.blur();
            }
          }}
        >
          <DatePicker
            label="Date"
            onValueChange={(value) => setDraft({ ...shown, date: value ?? '' })}
            value={shown.date}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={timeId}>Time (optional)</Label>
          <Input
            id={timeId}
            onBlur={() => {
              void commit();
            }}
            onChange={(event) => setDraft({ ...shown, time: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            type="time"
            value={shown.time}
          />
        </div>
      </div>
      {task.dueAt ? (
        <Button
          onClick={() => {
            setDraft(null);
            void save({ dueAt: null });
          }}
          size="sm"
          type="button"
          variant="ghost"
        >
          Clear due date
        </Button>
      ) : null}
    </ExpandingRow>
  );
}

export function TaskProperties({
  task,
  save,
  pendingPriority,
}: {
  task: Task;
  save: Save;
  pendingPriority?: TasksUpdateInput['priority'];
}) {
  const priority =
    pendingPriority ??
    (task.priority === 'low' || task.priority === 'high' ? task.priority : 'medium');
  return (
    <div className="divide-y divide-border">
      <ScheduleRow save={save} task={task} />
      <DueRow completed={task.status === 'completed'} save={save} task={task} />
      <Row icon={<SignalHigh />} label="Priority" stack>
        <div className="max-w-72">
          <PriorityPicker
            onChange={(value) => {
              void save({ priority: value });
            }}
            value={priority}
          />
        </div>
      </Row>
      <Row icon={<MapPin />} label="Location">
        <InlineText
          className="text-sm leading-7"
          label="Location"
          maxLength={500}
          onSave={(location) => save({ location: location || null })}
          placeholder="Add a location"
          value={task.location ?? ''}
        />
      </Row>
    </div>
  );
}
