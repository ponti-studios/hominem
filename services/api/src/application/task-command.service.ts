import {
  createStructuredChatCompletion,
  getReasoningConfig,
  normalizeOpenRouterError,
  StructuredOutputError,
  type AIUsageMetrics,
} from '@hominem/ai';
import { db } from '@hominem/db/core';
import { NotFoundError } from '@hominem/db/errors';
import { TaskRepository, type TaskRecord } from '@hominem/db/tasks';
import { runInTransaction } from '@hominem/db/transaction';

import type { TaskCommandInput, TaskStep } from '../schemas/task-command.schema';
import { planTaskCommand, toCommandTask, type TaskPlan } from './task-command.plan';
import {
  buildTaskCommandMessages,
  TASK_COMMAND_MAX_TOKENS,
  TaskCommandOutputSchema,
  type CommandTask,
  type TaskCommandOutput,
} from './task-command.prompt';

const OPEN_TASK_LIMIT = 150;
const DONE_TASK_LIMIT = 50;
// Pinned to the model the `task-command` evals measure, not the time-block override: weaker
// models act on a sentence that fits two tasks when they should ask which one.
const TASK_COMMAND_MODEL = 'z-ai/glm-5.3-flash';

async function loadCandidates(userId: string, input: TaskCommandInput): Promise<TaskRecord[]> {
  if (input.taskId) {
    const task = await TaskRepository.load(db, input.taskId, userId);
    const children = await TaskRepository.listChildren(db, { parentId: task.id, userId });
    return [task, ...children];
  }
  const [open, done] = await Promise.all(
    (
      [
        ['pending', OPEN_TASK_LIMIT],
        ['completed', DONE_TASK_LIMIT],
      ] as const
    ).map(([status, limit]) =>
      TaskRepository.list(db, { userId, status, limit, includeSubtasks: true }),
    ),
  );
  return [...open!, ...done!];
}

async function askModel(context: Parameters<typeof buildTaskCommandMessages>[0]) {
  const model = TASK_COMMAND_MODEL;
  try {
    return await createStructuredChatCompletion({
      model,
      schema: TaskCommandOutputSchema,
      schemaName: 'task_command',
      schemaDescription: 'What to do with the to-do list for one sentence.',
      reasoning: getReasoningConfig(model),
      maxCompletionTokens: TASK_COMMAND_MAX_TOKENS,
      temperature: 0,
      messages: buildTaskCommandMessages(context),
    });
  } catch (error) {
    if (error instanceof StructuredOutputError) throw error;
    throw normalizeOpenRouterError(error);
  }
}

export interface TaskCommandResult extends Omit<TaskPlan, 'writes'> {
  changes: TaskChange[];
}

interface TaskChange {
  kind: 'created' | 'updated' | 'completed' | 'reopened';
  task: TaskRecord;
  /** The task as it was before, absent for a new one. */
  before: TaskRecord | null;
  undo: TaskStep;
}

/** Applies every planned write together, so a sentence never lands half done. */
async function applyPlan(userId: string, plan: TaskPlan): Promise<TaskChange[]> {
  if (plan.writes.length === 0) return [];
  return runInTransaction(async (trx) => {
    const changes: TaskChange[] = [];
    for (const write of plan.writes) {
      if (write.type === 'create') {
        const task = await TaskRepository.create(trx, { ...write.input, userId });
        changes.push({
          kind: 'created',
          task,
          before: null,
          undo: { type: 'delete', id: task.id },
        });
      } else if (write.type === 'update') {
        const task = await TaskRepository.update(trx, write.before.id, userId, write.patch);
        changes.push({
          kind: 'updated',
          task,
          before: write.before,
          undo: { type: 'update', id: task.id, patch: write.previous },
        });
      } else {
        const task = await TaskRepository.setCompleted(
          trx,
          write.before.id,
          userId,
          write.completed,
        );
        changes.push({
          kind: write.completed ? 'completed' : 'reopened',
          task,
          before: write.before,
          undo: { type: 'complete', id: task.id, completed: !write.completed },
        });
      }
    }
    return changes;
  });
}

export async function runTaskCommand(
  userId: string,
  input: TaskCommandInput,
  now = new Date(),
  ask: (
    context: Parameters<typeof buildTaskCommandMessages>[0],
  ) => Promise<{ output: TaskCommandOutput; usage: AIUsageMetrics | null }> = askModel,
): Promise<{ result: TaskCommandResult; usage: AIUsageMetrics | null }> {
  const records = await loadCandidates(userId, input);
  const refs = new Map(records.map((task, index) => [`t${index + 1}`, task]));
  const refOf = new Map([...refs].map(([ref, task]) => [task.id, ref]));
  const chosenRef = input.chosenTaskId ? refOf.get(input.chosenTaskId) : undefined;
  if (input.chosenTaskId && !chosenRef) {
    throw new NotFoundError('Task', { taskId: input.chosenTaskId });
  }
  const tasks: CommandTask[] = [...refs].map(([ref, task]) =>
    toCommandTask(ref, task, input.timezone, refOf),
  );

  const { output, usage } = await ask({
    text: input.text,
    referenceDate: now.toISOString(),
    timezone: input.timezone,
    tasks,
    currentRef: input.taskId ? refOf.get(input.taskId) : undefined,
    chosenRef,
  });

  // Sub-tasks go one level deep: asked for on a sub-task's screen, a new one is its sibling.
  const current = records.find((task) => task.id === input.taskId);
  const { writes, ...plan } = planTaskCommand(output, {
    refs,
    timezone: input.timezone,
    now,
    parentTaskId: current ? (current.parentTaskId ?? current.id) : null,
  });
  const changes = await applyPlan(userId, { writes, ...plan });
  return { result: { ...plan, changes }, usage };
}

/** Runs confirmed deletes and undos in one go. Returns the steps that reverse them. */
export async function applyTaskSteps(userId: string, steps: TaskStep[]): Promise<TaskStep[]> {
  return runInTransaction(async (trx) => {
    const reverse: TaskStep[] = [];
    for (const step of steps) {
      if (step.type === 'delete') {
        await TaskRepository.remove(trx, step.id, userId);
        reverse.push({ type: 'restore', id: step.id });
      } else if (step.type === 'restore') {
        await TaskRepository.restore(trx, step.id, userId);
        reverse.push({ type: 'delete', id: step.id });
      } else if (step.type === 'complete') {
        await TaskRepository.setCompleted(trx, step.id, userId, step.completed);
        reverse.push({ type: 'complete', id: step.id, completed: !step.completed });
      } else {
        await TaskRepository.update(trx, step.id, userId, step.patch);
      }
    }
    return reverse.reverse();
  });
}
