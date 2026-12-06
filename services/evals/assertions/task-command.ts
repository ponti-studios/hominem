import type { AssertionValueFunctionContext } from 'promptfoo';

import {
  TaskCommandOutputSchema,
  type TaskOperation,
} from '../../api/src/application/task-command.prompt';
import type { Golden } from '../lib/golden';

interface Expected {
  kind: string;
  ops?: (Record<string, unknown> & { action: string; ref: string | null })[];
  matches?: string[];
  /** Refs that may or may not be listed. */
  optional?: string[];
}

// Anything set that the case didn't ask for is an invention.
const OPTIONAL_FIELDS = [
  'description',
  'priority',
  'due_date',
  'due_time',
  'scheduled_date',
  'scheduled_time',
  'duration_minutes',
  'location',
] as const;

function opProblems(expected: NonNullable<Expected['ops']>[number], actual: TaskOperation) {
  const problems: string[] = [];
  for (const field of ['title', 'location'] as const) {
    const words = expected[field] as string[] | undefined;
    const value = actual[field]?.toLowerCase() ?? '';
    if (words && !words.every((word) => value.includes(word))) {
      problems.push(`${field} "${actual[field]}" lacks ${words.join(', ')}`);
    }
  }
  for (const field of OPTIONAL_FIELDS) {
    if (field === 'location' && expected.location) continue;
    const want = expected[field];
    // "a|b" accepts either reading of an honestly ambiguous phrase.
    const accepted = typeof want === 'string' ? want.split('|') : [want ?? null];
    if (!accepted.includes(actual[field] as never)) {
      problems.push(`${field} is ${JSON.stringify(actual[field])}, wanted ${want ?? 'nothing'}`);
    }
  }
  if (!expected.title && actual.title) problems.push(`unasked title "${actual.title}"`);
  const clear = JSON.stringify(actual.clear ?? []);
  const wantClear = JSON.stringify(expected.clear ?? []);
  if (clear !== wantClear) problems.push(`clear is ${clear}, wanted ${wantClear}`);
  return problems;
}

function problemsWith(output: unknown, expected: Expected) {
  const actual = TaskCommandOutputSchema.parse(output);
  if (actual.kind !== expected.kind) return [`kind is ${actual.kind}, wanted ${expected.kind}`];

  if (expected.kind !== 'change' && actual.operations.length > 0) return ['changed something'];
  if (expected.matches) {
    const got = new Set(actual.matches);
    const missing = expected.matches.filter((ref) => !got.has(ref));
    const extra = [...got].filter(
      (ref) => !expected.matches!.includes(ref) && !expected.optional?.includes(ref),
    );
    return missing.length || extra.length
      ? [`matches ${actual.matches.join(',')}, wanted ${expected.matches.join(',')}`]
      : [];
  }
  if (!expected.ops) return [];
  if (actual.operations.length !== expected.ops.length) {
    return [`${actual.operations.length} operations, wanted ${expected.ops.length}`];
  }
  return expected.ops.flatMap((want, index) => {
    const op = actual.operations[index]!;
    if (op.action !== want.action || (want.ref && op.ref !== want.ref)) {
      return [`${op.action} ${op.ref}, wanted ${want.action} ${want.ref ?? ''}`];
    }
    return opProblems(want, op);
  });
}

export default function taskCommand(
  output: string | object,
  context: AssertionValueFunctionContext,
) {
  try {
    const golden = context.vars.golden as Golden;
    const problems = problemsWith(
      typeof output === 'string' ? JSON.parse(output) : output,
      JSON.parse(golden.expectedOutput) as Expected,
    );
    return {
      pass: problems.length === 0,
      score: problems.length === 0 ? 1 : 0,
      reason: problems.join('; ') || 'matches',
    };
  } catch (error) {
    return {
      pass: false,
      score: 0,
      reason: error instanceof Error ? error.message : String(error),
    };
  }
}
