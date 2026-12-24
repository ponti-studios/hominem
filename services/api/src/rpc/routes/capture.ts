// Brain dump RPC surface: extract a reviewable preview, then commit only selected edits.
// Extraction and AI usage metering live in capture.service.ts so MCP shares the same path.
import { Hono } from 'hono';

import {
  commitBrainDump,
  extractBrainDumpForUser,
  getCaptureProposal,
} from '../../application/capture.service';
import {
  BrainDumpCaptureParamSchema,
  BrainDumpCommitInputSchema,
  BrainDumpExtractInputSchema,
} from '../../schemas/capture.schema';
import { isServiceError, NotFoundError } from '../errors';
import { authMiddleware, type AppContext } from '../middleware/auth';
import { rateLimitMiddleware } from '../middleware/rate-limit';
import { BRAIN_DUMP_EXTRACTION_PROMPT } from '../prompts';
import { zValidator } from '../validator';

export const captureRoutes = new Hono<AppContext>()
  .use('*', authMiddleware)
  .use('/extract', rateLimitMiddleware({ bucket: 'ai-brain-dump-extract', windowSec: 60, max: 20 }))
  .post('/extract', zValidator('json', BrainDumpExtractInputSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const input = c.req.valid('json');

    try {
      return c.json(await extractBrainDumpForUser(userId, input, BRAIN_DUMP_EXTRACTION_PROMPT));
    } catch (error) {
      if (isServiceError(error) && error.statusCode < 500) throw error;
      return c.json(
        { error: 'Brain dump extraction failed', failureType: 'ai.brain_dump_extract.failed' },
        500,
      );
    }
  })
  .post('/commit', zValidator('json', BrainDumpCommitInputSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const result = await commitBrainDump(userId, c.req.valid('json'));
    return c.json(result, 201);
  })
  .get('/:captureId', zValidator('param', BrainDumpCaptureParamSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const { captureId } = c.req.valid('param');
    const state = await getCaptureProposal(userId, captureId);
    if (!state) throw new NotFoundError('CaptureProposal', { captureId });
    return c.json(state);
  });
