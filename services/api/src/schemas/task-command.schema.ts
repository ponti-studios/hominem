import { z } from 'zod';

import { UpdateTaskSchema } from './tasks.schema';

export const TaskCommandInputSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  timezone: z
    .string()
    .max(100)
    .refine((value) => {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }, 'Unknown time zone'),
  /** Set when the sentence was typed on one task's screen. */
  taskId: z.uuid().optional(),
  /** Set when the person picked a task after being asked which one. */
  chosenTaskId: z.uuid().optional(),
});

const TaskStepSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('delete'), id: z.uuid() }),
  z.object({ type: z.literal('restore'), id: z.uuid() }),
  z.object({ type: z.literal('complete'), id: z.uuid(), completed: z.boolean() }),
  z.object({ type: z.literal('update'), id: z.uuid(), patch: UpdateTaskSchema }),
]);

export const TaskStepsInputSchema = z.object({ steps: z.array(TaskStepSchema).min(1).max(40) });

export type TaskCommandInput = z.infer<typeof TaskCommandInputSchema>;
export type TaskStep = z.infer<typeof TaskStepSchema>;
