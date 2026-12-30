import { Hono } from 'hono';

import {
  deleteMemory,
  listMemoriesPage,
  listMemoryStamps,
  rememberMemory,
  toMemoryDto,
  updateMemory,
} from '../../application/memory.service';
import {
  listMemoriesPageInputSchema,
  listMemoryStampsInputSchema,
  MemoryParamSchema,
  rememberInputSchema,
  UpdateMemoryInputSchema,
} from '../../schemas/memory.schema';
import { authMiddleware, type AppContext } from '../middleware/auth';
import { zValidator } from '../validator';

// Memories are just notes with kind = 'memory' — see mcp/tools/memory.ts
// for the AI-facing surface over these same rows.
export const memoryRoutes = new Hono<AppContext>()
  .use('*', authMiddleware)
  .get('/', zValidator('query', listMemoriesPageInputSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const page = await listMemoriesPage(userId, c.req.valid('query'));
    return c.json({ ...page, memories: page.memories.map(toMemoryDto) });
  })
  .get('/ids', zValidator('query', listMemoryStampsInputSchema), async (c) => {
    return c.json(await listMemoryStamps(c.get('auth')!.userId, c.req.valid('query')));
  })
  .post('/', zValidator('json', rememberInputSchema), async (c) => {
    const result = await rememberMemory(c.get('auth')!.userId, c.req.valid('json'));
    return c.json(toMemoryDto(result.record), result.created ? 201 : 200);
  })
  .patch(
    '/:id',
    zValidator('param', MemoryParamSchema),
    zValidator('json', UpdateMemoryInputSchema),
    async (c) => {
      const { id } = c.req.valid('param');
      return c.json(await updateMemory(c.get('auth')!.userId, id, c.req.valid('json')));
    },
  )
  .delete('/:id', zValidator('param', MemoryParamSchema), async (c) => {
    return c.json(await deleteMemory(c.get('auth')!.userId, c.req.valid('param').id));
  });
