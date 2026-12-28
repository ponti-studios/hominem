import { Hono } from 'hono';

import { listFinanceTags } from '../../application/finance-tags.service';
import { authMiddleware, type AppContext } from '../middleware/auth';

export const tagsRoutes = new Hono<AppContext>().get('/list', authMiddleware, async (c) => {
  return c.json(await listFinanceTags(c.get('auth')!.userId), 200);
});
