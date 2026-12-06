import { taskSuggestions } from '@hominem/rpc/task-change';
import type { Task, TasksUpdateInput } from '@hominem/rpc/types';
import { EmptyState } from '@ponti-studios/ui/feedback';
import { SurfacePanel } from '@ponti-studios/ui/layout';
import { Button } from '@ponti-studios/ui/primitives';
import { Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router';

import { BackLink, BlockSkeleton, NarrowColumn, PageHeader } from '~/components/design';
import { useCompleteTask, useDeleteTask, useTaskDetail, useUpdateTask } from '~/hooks/use-tasks';
import { cn } from '~/lib/utils';

import { InlineText } from './inline-text';
import { Subtasks } from './subtasks';
import { TaskCheck } from './task-check';
import { TaskComposer, useCarriedReply } from './task-composer';
import { TaskProperties } from './task-properties';

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mt-8 mb-3 font-mono text-[11px] tracking-[0.16em] text-muted-foreground uppercase">
      {children}
    </h2>
  );
}

function TaskView({ task, subtasks }: { task: Task; subtasks: Task[] }) {
  const navigate = useNavigate();
  const carried = useCarriedReply();
  const updateTask = useUpdateTask(task.id);
  const completeTask = useCompleteTask(task.id);
  const deleteTask = useDeleteTask(task.id);
  const completed =
    (completeTask.isPending ? completeTask.variables : null) ?? task.status === 'completed';
  const done = subtasks.filter((child) => child.status === 'completed').length;

  /** Every edit on this screen saves by itself. False means it didn't stick. */
  async function save(patch: TasksUpdateInput) {
    try {
      await updateTask.mutateAsync(patch);
      return true;
    } catch {
      return false;
    }
  }

  const back = task.parentTaskId ? `/tasks/${task.parentTaskId}` : '/tasks';

  function handleDelete() {
    if (!window.confirm(`Delete "${task.title}"? This can't be undone.`)) return;
    deleteTask.mutate(undefined, {
      onSuccess: () => {
        navigate(back, { viewTransition: true });
      },
    });
  }

  const status = updateTask.isPending ? 'Saving…' : updateTask.isSuccess ? 'Saved' : '';
  const failed = updateTask.isError || completeTask.isError || deleteTask.isError;

  return (
    <NarrowColumn>
      <PageHeader
        actions={
          <>
            <span className="text-xs text-muted-foreground" role="status">
              {status}
            </span>
            <Button
              aria-label="Delete task"
              disabled={deleteTask.isPending}
              onClick={handleDelete}
              size="sm"
              variant="ghost"
            >
              <Trash2 aria-hidden className="size-4 text-muted-foreground" />
            </Button>
          </>
        }
        back={
          task.parentTaskId ? (
            <BackLink label="Back to parent task" to={`/tasks/${task.parentTaskId}`} />
          ) : (
            <BackLink label="Back to tasks" to="/tasks" />
          )
        }
        eyebrow={task.parentTaskId ? 'Sub-task' : 'Tasks'}
        title={
          <span className="mt-2 flex items-start gap-3">
            <TaskCheck
              className="mt-1.5 size-7 sm:mt-2 [&>svg]:size-4"
              completed={completed}
              disabled={completeTask.isPending}
              onToggle={() => completeTask.mutate(!completed)}
              title={task.title}
            />
            <span className="min-w-0 flex-1">
              <InlineText
                className={cn(
                  // Beats the touch-screen 16px rule for fields; a title this big never zooms.
                  'text-3xl! leading-[1.1]! tracking-[inherit] sm:text-4xl!',
                  completed && 'text-muted-foreground line-through',
                )}
                label="Title"
                maxLength={120}
                onSave={(title) => save({ title })}
                required
                value={task.title}
              />
            </span>
          </span>
        }
      />

      {failed ? (
        <p className="mb-4 text-sm text-destructive-text" role="alert">
          That change didn't save. Try again.
        </p>
      ) : null}

      <InlineText
        className="mb-6 min-h-16 text-[15px] leading-7"
        label="Notes"
        maxLength={2000}
        multiline
        onSave={(description) => save({ description: description || null })}
        placeholder="Add notes…"
        value={task.description ?? ''}
      />

      <SurfacePanel className="overflow-hidden p-0">
        <TaskProperties
          pendingPriority={updateTask.isPending ? updateTask.variables.priority : undefined}
          save={save}
          task={task}
        />
      </SurfacePanel>

      {/* One level of nesting: a sub-task only shows this if it somehow has its own. */}
      {!task.parentTaskId || subtasks.length > 0 ? (
        <>
          <SectionTitle>
            Sub-tasks{subtasks.length > 0 ? ` · ${done} of ${subtasks.length}` : ''}
          </SectionTitle>
          <SurfacePanel className="overflow-hidden p-0">
            <Subtasks parentId={task.id} tasks={subtasks} />
          </SurfacePanel>
        </>
      ) : null}

      <TaskComposer
        initialReply={carried}
        onCurrentDeleted={(reply) => navigate(back, { state: { reply }, viewTransition: true })}
        placeholder="Change this task…"
        suggestions={taskSuggestions(completed)}
        taskId={task.id}
      />
    </NarrowColumn>
  );
}

export function TaskDetailPage({ taskId }: { taskId: string }) {
  const { data, error, isPending, refetch } = useTaskDetail(taskId);
  const task = data?.task;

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

  return <TaskView key={task.id} subtasks={data.children} task={task} />;
}
