import { EmptyState } from '@ponti-studios/ui/feedback';
import { SectionIntro, SurfacePanel } from '@ponti-studios/ui/layout';
import { Badge, Button, SegmentedControl } from '@ponti-studios/ui/primitives';
import { Check, ChevronRight, Inbox, Plus, TriangleAlert } from 'lucide-react';
import { m } from 'motion/react';
import { useState } from 'react';
import { Link } from 'react-router';

import { ListSkeleton } from '~/components/design';
import { useCompleteTask, useTasksList } from '~/hooks/use-tasks';
import { formatTaskDate } from '~/lib/task-badges';
import { cn } from '~/lib/utils';

import { CreateTaskDialog } from './create-task-dialog';

type StatusFilter = 'pending' | 'completed' | 'all';

const FILTERS = [
  { value: 'pending', label: 'Open' },
  { value: 'completed', label: 'Completed' },
  { value: 'all', label: 'All' },
] as const;

function isStatusFilter(value: string): value is StatusFilter {
  return FILTERS.some((filter) => filter.value === value);
}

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
  return { label, at, overdue: at.getTime() < Date.now() };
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

function TaskRow({ task, index }: { task: Task; index: number }) {
  const completeTask = useCompleteTask(task.id);
  const schedule = scheduleFor(task);
  const completed = task.status === 'completed';

  return (
    <m.li
      animate={{ opacity: 1, y: 0 }}
      className="group flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:px-5"
      initial={{ opacity: 0, y: 6 }}
      transition={{
        delay: Math.min(index * 0.03, 0.24),
        type: 'spring',
        stiffness: 380,
        damping: 32,
      }}
    >
      <button
        aria-checked={completed}
        aria-label={completed ? `Reopen ${task.title}` : `Complete ${task.title}`}
        className={cn(
          'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
          'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
          completed
            ? 'border-primary bg-primary text-primary-foreground'
            : 'border-control-border text-transparent hover:border-primary hover:text-primary',
        )}
        disabled={completeTask.isPending}
        onClick={() => completeTask.mutate(!completed)}
        role="checkbox"
        type="button"
      >
        <Check aria-hidden className="size-3" strokeWidth={3} />
      </button>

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
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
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

export function TasksPage() {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const { data, error, isPending, refetch } = useTasksList();
  const tasks = data?.tasks ?? [];

  const openCount = tasks.filter((task) => task.status !== 'completed').length;
  const completedCount = tasks.length - openCount;

  const filtered = tasks
    .filter((task) => statusFilter === 'all' || task.status === statusFilter)
    .sort(statusFilter === 'completed' ? (a, b) => byNextMoment(b, a) : byNextMoment);

  const counts: Record<StatusFilter, number> = {
    pending: openCount,
    completed: completedCount,
    all: tasks.length,
  };

  function handleRetry() {
    // eslint-disable-next-line no-void -- fire-and-forget refetch, result intentionally unused
    void refetch();
  }

  const emptyCopy = {
    pending: {
      title: 'Nothing on your plate',
      description: 'When something needs doing, it lands here. Capturing one takes a few seconds.',
    },
    completed: {
      title: 'Nothing finished yet',
      description: 'Completed tasks stay here so you can see what you got through.',
    },
    all: {
      title: 'No tasks yet',
      description: 'Capture the first thing on your mind. It takes two seconds.',
    },
  }[statusFilter];

  return (
    <main className="h-full overflow-auto">
      <div className="mx-auto w-full max-w-3xl px-4 pt-8 pb-28 sm:px-6 sm:pt-10 sm:pb-32">
        <SectionIntro
          actions={
            <CreateTaskDialog
              trigger={
                <Button>
                  <Plus aria-hidden /> New task
                </Button>
              }
            />
          }
          description={
            tasks.length === 0
              ? 'Things to do, scheduled or not.'
              : `${openCount} open · ${completedCount} completed`
          }
          title="Tasks"
        />

        <div className="mt-6 mb-4">
          <SegmentedControl
            label="Filter tasks by status"
            onValueChange={(next) => {
              const [selected] = next;
              if (selected && isStatusFilter(selected)) setStatusFilter(selected);
            }}
            options={FILTERS.map((filter) => ({
              ariaLabel: `${filter.label}, ${counts[filter.value]} ${
                counts[filter.value] === 1 ? 'task' : 'tasks'
              }`,
              value: filter.value,
              label: (
                <span className="inline-flex items-center gap-1.5">
                  {filter.label}
                  <span className="text-[11px] tabular-nums opacity-60">
                    {counts[filter.value]}
                  </span>
                </span>
              ),
            }))}
            value={[statusFilter]}
          />
        </div>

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

        {!isPending && !error && filtered.length === 0 ? (
          <EmptyState
            action={
              <CreateTaskDialog
                trigger={
                  <Button>
                    <Plus aria-hidden /> New task
                  </Button>
                }
              />
            }
            description={emptyCopy.description}
            icon={<Inbox className="size-6" />}
            title={emptyCopy.title}
            variant="dashed"
          />
        ) : null}

        {!isPending && !error && filtered.length > 0 ? (
          <SurfacePanel className="overflow-hidden p-0">
            <ul aria-label="Tasks" className="divide-y divide-border">
              {filtered.map((task, index) => (
                <TaskRow index={index} key={task.id} task={task} />
              ))}
            </ul>
          </SurfacePanel>
        ) : null}
      </div>
    </main>
  );
}
