import { EmptyState } from '@ponti-studios/ui/feedback';
import { SurfacePanel } from '@ponti-studios/ui/layout';
import { Badge, Button } from '@ponti-studios/ui/primitives';
import { ArrowLeft, Check, ChevronRight, RotateCcw, Trash2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router';

import { BlockSkeleton } from '~/components/design';
import { useCompleteTask, useDeleteTask, useTaskDetail, useUpdateTask } from '~/hooks/use-tasks';
import { cn } from '~/lib/utils';

import { TaskForm } from './task-form';

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-4 text-[11px] font-medium tracking-[0.18em] text-muted-foreground uppercase">
      {children}
    </h2>
  );
}

export function TaskDetailPage({ taskId }: { taskId: string }) {
  const navigate = useNavigate();
  const { data, error, isPending, refetch } = useTaskDetail(taskId);
  const updateTask = useUpdateTask(taskId);
  const completeTask = useCompleteTask(taskId);
  const deleteTask = useDeleteTask(taskId);

  const task = data?.task;
  const children = data?.children ?? [];

  if (!task) {
    return (
      <main className="h-full overflow-auto">
        <div className="mx-auto w-full max-w-2xl px-4 pt-8 pb-28 sm:px-6 sm:pt-10 sm:pb-32">
          <Link
            aria-label="Back to tasks"
            className="inline-flex size-9 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground transition-colors hover:text-foreground"
            to="/tasks"
            viewTransition
          >
            <ArrowLeft aria-hidden className="size-4" />
          </Link>
          {isPending ? (
            <div className="mt-6 flex flex-col gap-2">
              <BlockSkeleton className="h-16" label="Loading task" />
              <BlockSkeleton className="h-64" label="Loading task" />
            </div>
          ) : null}
          {error ? (
            <EmptyState
              action={
                <Button
                  onClick={() => {
                    // eslint-disable-next-line no-void -- fire-and-forget refetch, result intentionally unused
                    void refetch();
                  }}
                  variant="secondary"
                >
                  Try again
                </Button>
              }
              description="We couldn't reach this task. Check your connection and retry."
              title="Task unavailable"
              variant="dashed"
            />
          ) : null}
          {!isPending && !error ? (
            <EmptyState
              description="This task doesn't exist, or you don't have access to it."
              title="Not found"
              variant="dashed"
            />
          ) : null}
        </div>
      </main>
    );
  }

  const isCompleted = task.status === 'completed';

  function goToTasksList() {
    // eslint-disable-next-line no-void -- fire-and-forget navigation, result intentionally unused
    void navigate('/tasks', { viewTransition: true });
  }

  function handleToggleComplete() {
    completeTask.mutate(!isCompleted);
  }

  function handleDelete() {
    if (!window.confirm(`Delete "${task?.title}"? This can't be undone.`)) return;
    deleteTask.mutate(undefined, { onSuccess: goToTasksList });
  }

  return (
    <main className="h-full overflow-auto">
      <div className="mx-auto w-full max-w-2xl px-4 pt-8 pb-28 sm:px-6 sm:pt-10 sm:pb-32">
        <div className="flex items-center justify-between gap-3">
          <Link
            aria-label="Back to tasks"
            className="inline-flex size-9 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground transition-colors hover:text-foreground"
            to="/tasks"
            viewTransition
          >
            <ArrowLeft aria-hidden className="size-4" />
          </Link>
          <div className="flex items-center gap-2">
            <Button
              disabled={completeTask.isPending}
              isLoading={completeTask.isPending}
              onClick={handleToggleComplete}
              variant={isCompleted ? 'outline' : 'default'}
            >
              {isCompleted ? (
                <>
                  <RotateCcw aria-hidden /> Reopen
                </>
              ) : (
                <>
                  <Check aria-hidden /> Complete
                </>
              )}
            </Button>
            <Button
              aria-label="Delete task"
              disabled={deleteTask.isPending}
              onClick={handleDelete}
              variant="ghost"
            >
              <Trash2 aria-hidden className="size-4 text-destructive-text" />
            </Button>
          </div>
        </div>

        <header className="mt-6 mb-6">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[11px] font-medium tracking-[0.18em] text-muted-foreground uppercase">
              Task
            </p>
            {isCompleted ? (
              <Badge variant="secondary">Completed</Badge>
            ) : task.priority ? (
              <Badge variant={task.priority === 'high' ? 'destructive' : 'outline'}>
                {task.priority} priority
              </Badge>
            ) : null}
            {task.artifactType === 'task_list' ? (
              <Badge variant="outline">{children.length} sub-tasks</Badge>
            ) : null}
          </div>
          <h1
            className={cn(
              'mt-2 text-balance text-3xl font-semibold tracking-tight',
              isCompleted ? 'text-muted-foreground line-through' : 'text-foreground',
            )}
          >
            {task.title}
          </h1>
          {task.description ? (
            <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">
              {task.description}
            </p>
          ) : null}
        </header>

        <SurfacePanel>
          <SectionTitle>Details</SectionTitle>
          <TaskForm
            hideSubmitUntilDirty
            initialTask={task}
            key={task.id}
            mode="edit"
            onSubmit={(input) => updateTask.mutate(input)}
            pending={updateTask.isPending}
            serverError={updateTask.isError ? 'Could not save changes.' : null}
            submitLabel="Save changes"
            variant="spacious"
          />
        </SurfacePanel>

        {task.artifactType === 'task_list' ? (
          <SurfacePanel className="mt-4">
            <SectionTitle>Sub-tasks</SectionTitle>
            {children.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Break this into steps and they'll show up here.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {children.map((child) => (
                  <li key={child.id}>
                    <Link
                      className="group flex items-center justify-between gap-3 py-2.5 text-sm"
                      to={`/tasks/${child.id}`}
                      viewTransition
                    >
                      <span
                        className={cn(
                          'truncate',
                          child.status === 'completed'
                            ? 'text-muted-foreground line-through'
                            : 'text-foreground',
                        )}
                      >
                        {child.title}
                      </span>
                      <ChevronRight
                        aria-hidden
                        className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </SurfacePanel>
        ) : null}
      </div>
    </main>
  );
}
