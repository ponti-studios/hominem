import { Hono } from 'hono';

import { listBudgets } from '../../application/finance-budgets.service';
import { financeBudgetListOutputSchema } from '../../schemas/finance.schema';
import { authMiddleware, type AppContext } from '../middleware/auth';

export const budgetRoutes = new Hono<AppContext>().get('/list', authMiddleware, async (c) =>
  c.json(financeBudgetListOutputSchema.parse(await listBudgets(c.get('auth')!.userId))),
);
