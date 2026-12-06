// Turns the model's answer into writes. Pure: everything the model says is checked here
// against the tasks it was shown before anything touches the database.
import type { CreateTaskInput, TaskRecord, UpdateTaskInput } from '@hominem/db/tasks';

import type { TaskStep } from '../schemas/task-command.schema';
import { CreateTaskSchema, UpdateTaskSchema } from '../schemas/tasks.schema';
import type { CommandTask, TaskCommandOutput, TaskOperation } from './task-command.prompt';
import { normalizeOffset } from './time-block-extraction.service';

const DEFAULT_DURATION_MINUTES = 60;

function localParts(iso: string, timezone: string) {
  const text = new Intl.DateTimeFormat('sv-SE', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
  return { date: text.slice(0, 10), time: text.slice(11, 16) };
}

/** A wall-clock date and time in the person's zone, as an ISO string with that day's offset. */
function fromLocal(date: string, time: string, timezone: string) {
  return normalizeOffset(`${date}T${time}:00+00:00`, timezone)!;
}

/** A due date with no time is stored as local midnight. */
function localLabel(iso: string | null, timezone: string) {
  if (!iso) return null;
  const { date, time } = localParts(iso, timezone);
  return time === '00:00' ? date : `${date} ${time}`;
}

export function toCommandTask(
  ref: string,
  task: TaskRecord,
  timezone: string,
  refOf: ReadonlyMap<string, string>,
): CommandTask {
  return {
    ref,
    title: task.title,
    status: task.status,
    priority: task.priority,
    due: localLabel(task.dueAt, timezone),
    scheduled: localLabel(task.scheduledStartAt, timezone),
    durationMinutes: task.durationMinutes,
    location: task.location,
    parentRef: task.parentTaskId ? (refOf.get(task.parentTaskId) ?? null) : null,
  };
}

interface PlanContext {
  refs: ReadonlyMap<string, TaskRecord>;
  timezone: string;
  now: Date;
  parentTaskId: string | null;
}

function dueFrom(op: TaskOperation, current: TaskRecord | null, context: PlanContext) {
  if (op.clear?.includes('due')) return null;
  if (!op.due_date && !op.due_time) return undefined;
  const existing = current?.dueAt ? localParts(current.dueAt, context.timezone) : null;
  const date =
    op.due_date ?? existing?.date ?? localParts(context.now.toISOString(), context.timezone).date;
  // Moving the day keeps the time the task already had.
  return fromLocal(date, op.due_time ?? existing?.time ?? '00:00', context.timezone);
}

function scheduleFrom(op: TaskOperation, current: TaskRecord | null, context: PlanContext) {
  if (op.clear?.includes('schedule')) {
    return { scheduledStartAt: null, scheduledEndAt: null };
  }
  const start = current?.scheduledStartAt ?? null;
  const moved = op.scheduled_date || op.scheduled_time;
  if (!moved && !(op.duration_minutes && start)) {
    return op.duration_minutes ? { durationMinutes: op.duration_minutes } : {};
  }
  const existing = start ? localParts(start, context.timezone) : null;
  const date =
    op.scheduled_date ??
    existing?.date ??
    localParts(context.now.toISOString(), context.timezone).date;
  const time = op.scheduled_time ?? existing?.time ?? '09:00';
  const startAt = moved ? fromLocal(date, time, context.timezone) : start!;
  const existingMinutes =
    start && current?.scheduledEndAt
      ? Math.round((Date.parse(current.scheduledEndAt) - Date.parse(start)) / 60000)
      : null;
  const minutes =
    op.duration_minutes ?? existingMinutes ?? current?.durationMinutes ?? DEFAULT_DURATION_MINUTES;
  return {
    scheduledStartAt: startAt,
    scheduledEndAt: new Date(Date.parse(startAt) + minutes * 60000).toISOString(),
    durationMinutes: minutes,
    timeZone: context.timezone,
  };
}

function fieldsFrom(op: TaskOperation, current: TaskRecord | null, context: PlanContext) {
  const due = dueFrom(op, current, context);
  return {
    ...(op.title?.trim() ? { title: op.title.trim().slice(0, 120) } : {}),
    ...(op.clear?.includes('description')
      ? { description: null }
      : op.description?.trim()
        ? { description: op.description.trim().slice(0, 2000) }
        : {}),
    ...(op.priority ? { priority: op.priority } : {}),
    ...(due !== undefined ? { dueAt: due } : {}),
    ...scheduleFrom(op, current, context),
    ...(op.clear?.includes('location')
      ? { location: null }
      : op.location?.trim()
        ? { location: op.location.trim().slice(0, 500) }
        : {}),
  };
}

type UndoPatch = Extract<TaskStep, { type: 'update' }>['patch'];

/** The values a patch is about to overwrite, for Undo. */
function previousValues(task: TaskRecord, patch: UpdateTaskInput): UndoPatch {
  return UpdateTaskSchema.parse(
    Object.fromEntries(Object.entries(task).filter(([key]) => key in patch)),
  );
}

type TaskWrite =
  | { type: 'create'; input: Omit<CreateTaskInput, 'userId'> }
  | { type: 'update'; before: TaskRecord; patch: UpdateTaskInput; previous: UndoPatch }
  | { type: 'complete'; before: TaskRecord; completed: boolean };

export interface TaskPlan {
  status: 'done' | 'found' | 'clarify' | 'unsupported';
  reply: string;
  writes: TaskWrite[];
  /** Waiting for the person to say yes. */
  deletes: { id: string; title: string; subtaskCount: number }[];
  /** Tasks to pick from when the sentence could mean several. */
  choices: { id: string; title: string }[];
  /** Answer to a question about the list. */
  matches: (TaskRecord & { childCount: number })[];
}

const NOT_UNDERSTOOD = 'I couldn’t work out what to change. Try saying it another way.';

function emptyPlan(status: TaskPlan['status'], reply: string): TaskPlan {
  return { status, reply, writes: [], deletes: [], choices: [], matches: [] };
}

/** Models sometimes split one edit across two operations on the same task; join them. */
function mergeUpdates(operations: TaskOperation[]) {
  const updates = new Map<string, TaskOperation>();
  return operations.flatMap((op) => {
    if (op.action !== 'update' || !op.ref) return [op];
    const first = updates.get(op.ref);
    if (!first) {
      const copy = { ...op };
      updates.set(op.ref, copy);
      return [copy];
    }
    const clear = [...(first.clear ?? []), ...(op.clear ?? [])];
    Object.assign(
      first,
      Object.fromEntries(Object.entries(op).filter(([, value]) => value !== null)),
    );
    first.clear = clear;
    return [];
  });
}

function subtaskCount(task: TaskRecord, refs: PlanContext['refs']) {
  return [...refs.values()].filter((other) => other.parentTaskId === task.id).length;
}

/**
 * Deleting a task already takes its sub-tasks with it, so listing both would delete the
 * sub-task twice and fail the whole confirmation.
 */
function withoutCovered(deletes: TaskPlan['deletes'], refs: PlanContext['refs']) {
  const ids = new Set(deletes.map((task) => task.id));
  const parents = new Map([...refs.values()].map((task) => [task.id, task.parentTaskId]));
  const covered = (id: string): boolean => {
    const parent = parents.get(id);
    return parent ? ids.has(parent) && !covered(parent) : false;
  };
  return deletes.filter((task) => !covered(task.id));
}

export function planTaskCommand(output: TaskCommandOutput, context: PlanContext): TaskPlan {
  const matched = [...new Set(output.matches)].flatMap((ref) => context.refs.get(ref) ?? []);

  if (output.kind === 'unsupported') {
    return emptyPlan('unsupported', output.reply || NOT_UNDERSTOOD);
  }
  if (output.kind === 'find') {
    return {
      ...emptyPlan('found', output.reply),
      matches: matched.map((task) => ({ ...task, childCount: subtaskCount(task, context.refs) })),
    };
  }
  if (output.kind === 'clarify') {
    if (matched.length < 2) return emptyPlan('unsupported', NOT_UNDERSTOOD);
    return {
      ...emptyPlan('clarify', output.reply || 'Which one?'),
      choices: matched.map((task) => ({ id: task.id, title: task.title })),
    };
  }

  const plan = emptyPlan('done', output.reply);
  const touched = new Set<string>();
  for (const op of mergeUpdates(output.operations)) {
    if (op.action === 'create') {
      const parsed = CreateTaskSchema.safeParse({
        ...fieldsFrom(op, null, context),
        artifactType: 'task',
        parentTaskId: context.parentTaskId,
      });
      // One unusable operation means the sentence was misread, so nothing is applied.
      if (!parsed.success) return emptyPlan('unsupported', NOT_UNDERSTOOD);
      const { participants: _participants, ...input } = parsed.data;
      plan.writes.push({ type: 'create', input });
      continue;
    }

    const task = op.ref ? context.refs.get(op.ref) : undefined;
    if (!task) return emptyPlan('unsupported', NOT_UNDERSTOOD);
    const key = `${op.action}:${task.id}`;
    if (touched.has(key)) continue;
    touched.add(key);

    if (op.action === 'delete') {
      plan.deletes.push({
        id: task.id,
        title: task.title,
        subtaskCount: subtaskCount(task, context.refs),
      });
    } else if (op.action === 'complete' || op.action === 'reopen') {
      const completed = op.action === 'complete';
      if ((task.status === 'completed') !== completed) {
        plan.writes.push({ type: 'complete', before: task, completed });
      }
    } else {
      const parsed = UpdateTaskSchema.safeParse(fieldsFrom(op, task, context));
      if (!parsed.success) return emptyPlan('unsupported', NOT_UNDERSTOOD);
      const { participants: _participants, ...patch } = parsed.data;
      plan.writes.push({
        type: 'update',
        before: task,
        patch,
        previous: previousValues(task, patch),
      });
    }
  }

  if (plan.writes.length === 0 && plan.deletes.length === 0) {
    return emptyPlan('unsupported', output.reply || NOT_UNDERSTOOD);
  }
  plan.deletes = withoutCovered(plan.deletes, context.refs);
  return plan;
}
