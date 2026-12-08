import {
  simulateRunway,
  runwayScenarioInputSchema,
  getRunwaySettings,
  removeRunwayBudget,
  saveRunwayBudget,
  saveRunwayCurrency,
} from '@hominem/finance-services';
import { Hono } from 'hono';
import { z } from 'zod';

import { authMiddleware } from '../middleware/auth';
import type { AppContext } from '../middleware/auth';
import { zValidator } from '../validator';

const runwayCurrencySchema = z.object({ currencyCode: z.string().regex(/^[A-Z]{3}$/) });
const runwayBudgetSchema = z.object({
  categoryId: z.string().uuid(),
  currencyCode: z.string().regex(/^[A-Z]{3}$/),
  amount: z.number().finite().nonnegative(),
});
const runwayBudgetDeleteSchema = z.object({ budgetId: z.string().uuid() });

export const runwayRoutes = new Hono<AppContext>()
  .get('/settings', authMiddleware, async (c) =>
    c.json(await getRunwaySettings(c.get('auth')!.userId)),
  )
  .post(
    '/settings/currency',
    authMiddleware,
    zValidator('json', runwayCurrencySchema),
    async (c) => {
      await saveRunwayCurrency(c.get('auth')!.userId, c.req.valid('json').currencyCode);
      return c.json({ success: true });
    },
  )
  .post('/settings/budget', authMiddleware, zValidator('json', runwayBudgetSchema), async (c) => {
    await saveRunwayBudget({ userId: c.get('auth')!.userId, ...c.req.valid('json') });
    return c.json({ success: true });
  })
  .post(
    '/settings/budget/delete',
    authMiddleware,
    zValidator('json', runwayBudgetDeleteSchema),
    async (c) => {
      await removeRunwayBudget(c.get('auth')!.userId, c.req.valid('json').budgetId);
      return c.json({ success: true });
    },
  )
  .post('/calculate', authMiddleware, zValidator('json', runwayScenarioInputSchema), (c) =>
    c.json(simulateRunway(c.req.valid('json'))),
  );
