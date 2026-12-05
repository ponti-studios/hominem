import type { Task } from '@hominem/rpc/types';
import { ChevronRight, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { useCompleteTask, useCreateTask } from '~/hooks/use-tasks';
import { cn } from '~/lib/utils';

import { TaskCheck } from './task-check';

function SubtaskRow({ task }: { task: Task }) {
  const completeTask = useCompleteTask(task.id);
  const completed = task.status === 'completed';
  return (
    <li className="group flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/40 sm:px-5">
      <TaskCheck
        completed={completed}
        disabled={completeTask.isPending}
        onToggle={() => completeTask.mutate(!completed)}
        title={task.title}
      />
      <Link
        className="focus-visible:outline-ring flex min-w-0 flex-1 items-center justify-between gap-3 rounded-md text-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-4"
        to={`/tasks/${task.id}`}
        viewTransition
      >
        <span className={cn('truncate', completed && 'text-muted-foreground line-through')}>
          {task.title}
        </span>
        <ChevronRight
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5"
        />
      </Link>
    </li>
  );
}

export function Subtasks({ parentId, tasks }: { parentId: string; tasks: Task[] }) {
  const createTask = useCreateTask();
  const [title, setTitle] = useState('');

  function add(event: React.FormEvent) {
    event.preventDefault();
    const next = title.trim();
    if (!next || createTask.isPending) return;
    createTask.mutate(
      { title: next, artifactType: 'task', parentTaskId: parentId },
      { onSuccess: () => setTitle((current) => (current.trim() === next ? '' : current)) },
    );
  }

  return (
    <>
      {tasks.length > 0 ? (
        <ul aria-label="Sub-tasks" className="divide-y divide-border border-b border-border">
          {tasks.map((task) => (
            <SubtaskRow key={task.id} task={task} />
          ))}
        </ul>
      ) : null}
      <form className="flex items-center gap-3 px-4 py-2.5 sm:px-5" onSubmit={add}>
        <Plus aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        <input
          aria-label="Add a sub-task"
          className="min-h-7 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
          maxLength={120}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Add a sub-task and press Enter"
          value={title}
        />
      </form>
      {createTask.isError ? (
        <p className="px-4 pb-3 text-sm text-destructive-text sm:px-5" role="alert">
          Couldn't add that sub-task.
        </p>
      ) : null}
    </>
  );
}
