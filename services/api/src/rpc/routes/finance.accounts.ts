import { Hono } from 'hono';
import { z } from 'zod';

import {
  createFinanceAccount,
  deleteFinanceAccount,
  getFinanceAccount,
  listAllFinanceAccounts,
  listFinanceAccounts,
  updateFinanceAccount,
} from '../../application/finance-accounts.service';
import {
  financeAccountCreateInputSchema,
  financeAccountsOutputSchema,
} from '../../schemas/finance.schema';
import type { AppContext } from '../middleware/auth';
import { authMiddleware } from '../middleware/auth';
import { zValidator } from '../validator';

const accountListSchema = z.object({
  includeInactive: z.coerce.boolean().optional().default(false),
  includeClosed: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});

const accountGetSchema = z.object({
  id: z.string().uuid(),
});

const accountCreateSchema = financeAccountCreateInputSchema.pick({
  accountType: true,
  currencyCode: true,
  name: true,
});

const accountUpdateSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).optional(),
  type: z.string().min(1).optional(),
  institutionId: z.string().optional(),
  archived: z.boolean().optional(),
});

export const accountsRoutes = new Hono<AppContext>()
  .get('/list', authMiddleware, zValidator('query', accountListSchema), async (c) => {
    const result = await listFinanceAccounts(c.get('auth')!.userId, c.req.valid('query'));
    return c.json(financeAccountsOutputSchema.parse(result));
  })
  .get('/get', authMiddleware, zValidator('query', accountGetSchema), async (c) => {
    return c.json(await getFinanceAccount(c.get('auth')!.userId, c.req.valid('query').id));
  })
  .post('/create', authMiddleware, zValidator('json', accountCreateSchema), async (c) => {
    return c.json(await createFinanceAccount(c.get('auth')!.userId, c.req.valid('json')), 201);
  })
  .post('/delete', authMiddleware, zValidator('json', accountGetSchema), async (c) => {
    return c.json(await deleteFinanceAccount(c.get('auth')!.userId, c.req.valid('json').id), 200);
  })
  .post('/update', authMiddleware, zValidator('json', accountUpdateSchema), async (c) => {
    return c.json(await updateFinanceAccount(c.get('auth')!.userId, c.req.valid('json')), 200);
  })
  .get('/all', authMiddleware, async (c) => {
    return c.json(await listAllFinanceAccounts(c.get('auth')!.userId), 200);
  });
