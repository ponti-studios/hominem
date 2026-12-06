// Deterministic answers for the task box (see apps/omiro/tests/flows/tasks-command.yaml).
// It reads the same user message the real model gets and only knows a few sentence shapes:
// "add X tomorrow [and add Y tomorrow]", "what is due ...?", "mark the X done", "delete X".
import { z } from 'zod';

import type { TaskCommandOutput, TaskOperation } from '../application/task-command.prompt';

const taskLineSchema = z.object({
  ref: z.string(),
  title: z.string(),
  status: z.string(),
  due: z.string().optional(),
});

function operation(patch: Partial<TaskOperation> & Pick<TaskOperation, 'action'>): TaskOperation {
  return {
    ref: null,
    title: null,
    description: null,
    priority: null,
    due_date: null,
    due_time: null,
    scheduled_date: null,
    scheduled_time: null,
    duration_minutes: null,
    location: null,
    clear: null,
    ...patch,
  };
}

function answer(
  kind: TaskCommandOutput['kind'],
  reply: string,
  rest: Partial<Pick<TaskCommandOutput, 'operations' | 'matches'>> = {},
): TaskCommandOutput {
  return { kind, reply, operations: [], matches: [], ...rest };
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function scriptedTaskCommand(userText: string): TaskCommandOutput {
  const sentence = userText.match(/^Sentence: ([\s\S]*)$/m)?.[1]?.trim() ?? '';
  const tomorrow = userText.match(/(\d{4}-\d{2}-\d{2}) \(tomorrow\)/)?.[1] ?? null;
  const currentRef = userText.match(/They are looking at task (t\d+)\./)?.[1];
  const chosenRef = userText.match(/they chose (t\d+)\./)?.[1];
  const tasks = userText
    .split('\n')
    .filter((line) => line.startsWith('{"ref":'))
    .map((line) => taskLineSchema.parse(JSON.parse(line)));
  const open = tasks.filter((task) => task.status !== 'completed');
  const named = (words: string) =>
    open.filter((task) => task.title.toLowerCase().includes(words.toLowerCase()));
  const notUnderstood = answer('unsupported', 'I can only help with your tasks.');

  if (/^add /i.test(sentence)) {
    const operations = sentence.split(/ and (?=add )/i).map((part) => {
      const text = part.replace(/^add /i, '');
      const title = text.replace(/ tomorrow$/i, '');
      return operation({
        action: 'create',
        title: capitalize(title),
        due_date: title === text ? null : tomorrow,
      });
    });
    return answer('change', 'Added.', { operations });
  }

  if (/^what is due\b/i.test(sentence)) {
    return answer('find', 'Due this week', {
      matches: open.filter((task) => task.due).map((task) => task.ref),
    });
  }

  const done = sentence.match(/^mark the (.+) done$/i)?.[1];
  const remove = sentence.match(/^delete (.+)$/i)?.[1];
  const words = done ?? remove;
  if (!words) return notUnderstood;

  const matches = chosenRef
    ? tasks.filter((task) => task.ref === chosenRef)
    : words === 'this'
      ? tasks.filter((task) => task.ref === currentRef)
      : named(words);
  if (matches.length > 1) {
    return answer('clarify', 'Which one?', { matches: matches.map((task) => task.ref) });
  }
  const [match] = matches;
  if (!match) return notUnderstood;
  return answer('change', done ? 'Marked done.' : 'Deleting.', {
    operations: [operation({ action: done ? 'complete' : 'delete', ref: match.ref })],
  });
}
