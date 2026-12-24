import { listSuggestions } from '@hominem/rpc/task-change';
import { isOverdue } from '@hominem/rpc/task-when';
import { EmptyState } from '@ponti-studios/ui/feedback';
import { SurfacePanel } from '@ponti-studios/ui/layout';
import { Badge, Button } from '@ponti-studios/ui/primitives';
import { ChevronRight, Inbox, TriangleAlert, X } from 'lucide-react';
import { m } from 'motion/react';
import { useState } from 'react';
import { Link } from 'react-router';

import { ListSkeleton } from '~/components/design';
import { PageHeader } from '~/components/design/page-header';
import { useCompleteTask, useTasksList } from '~/hooks/use-tasks';
import { formatTaskDate } from '~/lib/task-badges';
import { cn } from '~/lib/utils';

import { TaskCheck } from './task-check';
import { TaskComposer, useCarriedReply } from './task-composer';

type View = 'open' | 'completed' | 'all';

// Each view is a page in the Tasks section nav, titled like every other section.
const VIEWS = {
  open: {
    title: 'Tasks',
    empty: {
      title: 'Nothing on your plate',
      description: 'When something needs doing, say it below and it lands here.',
    },
  },
  completed: {
    title: 'Completed',
    empty: {
      title: 'Nothing finished yet',
      description: 'Completed tasks stay here so you can see what you got through.',
    },
  },
  all: {
    title: 'All tasks',
    empty: {
      title: 'No tasks yet',
      description: 'Say the first thing on your mind in the box below.',
    },
  },
} as const;

const PRIORITY_TONE: Record<string, string> = {
  high: 'bg-destructive',
  medium: 'bg-warning',
  low: 'bg-muted-foreground/50',
};

type Task = NonNullable<ReturnType<typeof useTasksList>['data']>['tasks'][number];

/** The next moment a task happens: its slot if scheduled, otherwise its due date. */
function scheduleFor(task: Task): { label: string; at: Date; overdue: boolean } | null {
  const value = task.scheduledStartAt ?? task.dueAt;
  if (!value) return null;
  const at = new Date(value);
  const label = task.scheduledStartAt
    ? `${formatTaskDate(value)}, ${at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`
    : `Due ${formatTaskDate(value)}`;
  return { label, at, overdue: isOverdue(value) };
}

function priorityRank(priority: string) {
  return priority === 'high' ? 0 : priority === 'medium' ? 1 : 2;
}

function byNextMoment(left: Task, right: Task) {
  const leftAt = left.scheduledStartAt ?? left.dueAt;
  const rightAt = right.scheduledStartAt ?? right.dueAt;
  if (leftAt && rightAt) return new Date(leftAt).getTime() - new Date(rightAt).getTime();
  if (leftAt) return -1;
  if (rightAt) return 1;
  return priorityRank(left.priority) - priorityRank(right.priority);
}

type TaskGroupLabel = 'Overdue' | 'Today' | 'Upcoming' | 'No date';
const TASK_GROUP_ORDER: readonly TaskGroupLabel[] = ['Overdue', 'Today', 'Upcoming', 'No date'];

function dayStart(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
}

function groupOpenTasks(
  tasks: Task[],
  now = new Date(),
): { label: TaskGroupLabel; tasks: Task[] }[] {
  const groups = new Map<TaskGroupLabel, Task[]>();
  for (const task of tasks) {
    const schedule = scheduleFor(task);
    const label: TaskGroupLabel = !schedule
      ? 'No date'
      : schedule.overdue
        ? 'Overdue'
        : dayStart(schedule.at) === dayStart(now)
          ? 'Today'
          : 'Upcoming';
    groups.set(label, [...(groups.get(label) ?? []), task]);
  }
  return TASK_GROUP_ORDER.flatMap((label) => {
    const grouped = groups.get(label);
    return grouped?.length ? [{ label, tasks: grouped }] : [];
  });
}

function TaskRow({ task, index, fresh }: { task: Task; index: number; fresh: boolean }) {
  const completeTask = useCompleteTask(task.id);
  const schedule = scheduleFor(task);
  const completed = task.status === 'completed';

  return (
    <m.li
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        'group flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:px-5',
        fresh && 'bg-accent',
      )}
      initial={{ opacity: 0, y: 6 }}
      transition={{
        delay: Math.min(index * 0.03, 0.24),
        type: 'spring',
        stiffness: 380,
        damping: 32,
      }}
    >
      <TaskCheck
        className="mt-0.5"
        completed={completed}
        disabled={completeTask.isPending}
        onToggle={() => completeTask.mutate(!completed)}
        title={task.title}
      />

      <Link
        className="focus-visible:outline-ring min-w-0 flex-1 rounded-lg outline-none focus-visible:outline-2 focus-visible:outline-offset-4"
        prefetch="intent"
        to={`/tasks/${task.id}`}
        viewTransition
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p
              className={cn(
                'truncate text-[15px] leading-6 font-medium',
                completed ? 'text-muted-foreground line-through' : 'text-foreground',
              )}
            >
              {task.title}
            </p>
            {task.description ? (
              <p className="mt-0.5 truncate text-[13px] text-muted-foreground">
                {task.description}
              </p>
            ) : null}
          </div>

          <span className="flex shrink-0 items-center gap-2 text-[12px] text-muted-foreground tabular-nums">
            {schedule ? (
              <span
                className={cn(!completed && schedule.overdue && 'text-destructive-text')}
                title={schedule.at.toLocaleString('en-US')}
              >
                {schedule.label}
              </span>
            ) : null}
            <ChevronRight
              aria-hidden
              className="size-4 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5"
            />
          </span>
        </div>

        {task.priority || task.childCount > 0 ? (
          <div className="mt-1.5 flex items-center gap-3">
            {task.priority ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground capitalize">
                <span
                  aria-hidden
                  className={cn(
                    'size-1.5 rounded-full',
                    PRIORITY_TONE[task.priority] ?? 'bg-muted-foreground/50',
                  )}
                />
                {task.priority}
              </span>
            ) : null}
            {task.childCount > 0 ? (
              <Badge variant="secondary">
                {task.childCount} {task.childCount === 1 ? 'sub-task' : 'sub-tasks'}
              </Badge>
            ) : null}
          </div>
        ) : null}
      </Link>
    </m.li>
  );
}

export function TasksPage({ view }: { view: View }) {
  const { data, error, isPending, refetch } = useTasksList();
  const tasks = data?.tasks ?? [];
  const { title, empty } = VIEWS[view];
  // The answer to a question typed in the box, shown in place of the view.
  const [found, setFound] = useState<{ reply: string; tasks: Task[] } | null>(null);
  const [fresh, setFresh] = useState<string[]>([]);
  const carried = useCarriedReply();

  const openCount = tasks.filter((task) => task.status !== 'completed').length;
  const completedCount = tasks.length - openCount;

  const inView = tasks
    .filter((task) => view === 'all' || (task.status === 'completed') === (view === 'completed'))
    .sort(view === 'completed' ? (a, b) => byNextMoment(b, a) : byNextMoment);
  // Prefer the live row, so ticking a found task off shows right away.
  const filtered = found
    ? found.tasks.map((match) => tasks.find((task) => task.id === match.id) ?? match)
    : inView;
  const freshIds = new Set(fresh);
  const openTitles = tasks
    .filter((task) => task.status !== 'completed')
    .sort(byNextMoment)
    .map((task) => task.title);

  function handleRetry() {
    // eslint-disable-next-line no-void -- fire-and-forget refetch, result intentionally unused
    void refetch();
  }

  const groups =
    view === 'open' && !found
      ? groupOpenTasks(filtered)
      : filtered.length > 0
        ? [{ label: null, tasks: filtered }]
        : [];

  return (
    <div className="flex flex-1 flex-col">
      <PageHeader
        description={
          tasks.length === 0
            ? 'Things to do, scheduled or not.'
            : `${openCount} open · ${completedCount} completed`
        }
        title={title}
      />

      {isPending ? (
        <SurfacePanel className="p-2">
          <ListSkeleton rows={4} />
        </SurfacePanel>
      ) : null}

      {error ? (
        <EmptyState
          action={
            <Button onClick={handleRetry} variant="secondary">
              Try again
            </Button>
          }
          description="We couldn't reach your list. Check your connection and retry."
          icon={<TriangleAlert className="size-6" />}
          title="Tasks unavailable"
          variant="dashed"
        />
      ) : null}

      {found ? (
        <Button className="mb-3" onClick={() => setFound(null)} variant="secondary">
          {found.reply} · Show all <X aria-hidden />
        </Button>
      ) : null}

      {!isPending && !error && filtered.length === 0 ? (
        <EmptyState
          description={empty.description}
          icon={<Inbox className="size-6" />}
          title={empty.title}
          variant="dashed"
        />
      ) : null}

      {!isPending && !error && groups.length > 0 ? (
        <div className="flex flex-col gap-5">
          {groups.map((group) => (
            <section
              aria-label={group.label ?? title}
              className="flex flex-col"
              key={group.label ?? 'all'}
            >
              {group.label ? (
                <h2
                  className={cn(
                    'mb-2 flex items-center gap-2 px-1 font-mono text-[11px] tracking-[0.14em] uppercase',
                    group.label === 'Overdue' ? 'text-destructive-text' : 'text-muted-foreground',
                  )}
                >
                  {group.label}
                  <span className="font-sans text-[11px] tracking-normal text-muted-foreground normal-case tabular-nums">
                    {group.tasks.length}
                  </span>
                </h2>
              ) : null}
              <SurfacePanel className="overflow-hidden p-0">
                <ul
                  aria-label={group.label ? `${group.label} tasks` : 'Tasks'}
                  className="divide-y divide-border"
                >
                  {group.tasks.map((task, index) => (
                    <TaskRow
                      fresh={freshIds.has(task.id)}
                      index={index}
                      key={task.id}
                      task={task}
                    />
                  ))}
                </ul>
              </SurfacePanel>
            </section>
          ))}
        </div>
      ) : null}

      <TaskComposer
        initialReply={carried}
        onChanged={(ids) => {
          setFresh(ids);
          if (ids.length > 0) setFound(null);
        }}
        onFound={(reply, matches) => setFound({ reply, tasks: matches })}
        placeholder="Add, find, change or delete tasks…"
        suggestions={listSuggestions(openTitles)}
      />
    </div>
  );
}
