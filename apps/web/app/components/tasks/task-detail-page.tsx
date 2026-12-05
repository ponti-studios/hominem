import { EmptyState } from '@ponti-studios/ui/feedback';
import { SurfacePanel } from '@ponti-studios/ui/layout';
import { Badge, Button } from '@ponti-studios/ui/primitives';
import { Check, ChevronRight, RotateCcw, Trash2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router';

import { BackLink, BlockSkeleton, NarrowColumn, PageHeader } from '~/components/design';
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
      <NarrowColumn>
        <PageHeader
          back={<BackLink to="/tasks" label="Back to tasks" />}
          eyebrow="Tasks"
          title="Task"
        />
        {isPending ? (
          <div className="flex flex-col gap-2">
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
      </NarrowColumn>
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
    <NarrowColumn>
      <PageHeader
        back={<BackLink to="/tasks" label="Back to tasks" />}
        eyebrow="Tasks"
        title={
          <span className={cn(isCompleted && 'text-muted-foreground line-through')}>
            {task.title}
          </span>
        }
        description={task.description || undefined}
        badges={
          <>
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
          </>
        }
        actions={
          <>
            <Button
              disabled={completeTask.isPending}
              isLoading={completeTask.isPending}
              onClick={handleToggleComplete}
              size="sm"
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
              size="sm"
              variant="ghost"
            >
              <Trash2 aria-hidden className="size-4 text-destructive-text" />
            </Button>
          </>
        }
      />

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
    </NarrowColumn>
  );
}
