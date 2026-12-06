import { randomUUID } from 'node:crypto';

import { getStructuredOutputUsage } from '@hominem/ai';
import { logger } from '@hominem/telemetry';
import { Hono } from 'hono';

import {
  assertAIUsageAllowed,
  recordAIUsageEvent,
  startAIUsageTimer,
} from '../../application/ai-usage.service';
import { applyTaskSteps, runTaskCommand } from '../../application/task-command.service';
import { TaskCommandInputSchema, TaskStepsInputSchema } from '../../schemas/task-command.schema';
import { authMiddleware, type AppContext } from '../middleware/auth';
import { rateLimitMiddleware } from '../middleware/rate-limit';
import { zValidator } from '../validator';

// "Tell Hominem what to do with your tasks". Mounted under /tasks by tasks.ts.
export const taskCommandRoutes = new Hono<AppContext>()
  .use('*', authMiddleware)
  .use('/command', rateLimitMiddleware({ bucket: 'ai-task-command', windowSec: 60, max: 30 }))
  .post('/command', zValidator('json', TaskCommandInputSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    await assertAIUsageAllowed(userId);

    const eventId = randomUUID();
    const getDurationMs = startAIUsageTimer();
    // Usage rows share the existing task_extract feature; a new one needs a migration.
    const event = {
      eventId,
      userId,
      feature: 'task_extract',
      operation: 'structured_output',
      metadata: { kind: 'task_command' },
    } as const;
    try {
      const { result, usage } = await runTaskCommand(userId, c.req.valid('json'));
      await recordAIUsageEvent({
        ...event,
        usage,
        status: 'succeeded',
        durationMs: getDurationMs(),
      });
      return c.json(result);
    } catch (error) {
      await recordAIUsageEvent({
        ...event,
        usage: getStructuredOutputUsage(error),
        status: 'failed',
        error,
        durationMs: getDurationMs(),
      });
      logger.error('ai_task_command_failed', {
        operation: 'ai.task_command',
        error_name: error instanceof Error ? error.name : 'unknown',
      });
      throw error;
    }
  })
  .post('/steps', zValidator('json', TaskStepsInputSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const undo = await applyTaskSteps(userId, c.req.valid('json').steps);
    return c.json({ undo });
  });
