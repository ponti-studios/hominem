import { Hono } from 'hono';

import { getCurrentRulebook } from '../../application/finance.rulings.service';
import { authMiddleware, type AppContext } from '../middleware/auth';

export const rulingsRoutes = new Hono<AppContext>().get('/current', authMiddleware, async (c) =>
  c.json(await getCurrentRulebook(c.get('auth')!.userId)),
);
