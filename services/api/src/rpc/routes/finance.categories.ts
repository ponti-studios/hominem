import { Hono } from 'hono';
import { z } from 'zod';

import {
  createFinanceCategory,
  deleteFinanceCategory,
  listFinanceCategories,
  mergeFinanceCategories,
  renameFinanceCategory,
} from '../../application/finance-categories.service';
import { financeCategoryNameSchema } from '../../schemas/finance.schema';
import { authMiddleware, type AppContext } from '../middleware/auth';
import { zValidator } from '../validator';

// Every write takes ids, never names: two categories can share a name, and that is exactly
// when someone comes here to merge them.
const createSchema = z.object({ name: financeCategoryNameSchema });
const renameSchema = z.object({ id: z.uuid(), name: financeCategoryNameSchema });
const mergeSchema = z.object({ fromIds: z.array(z.uuid()).min(1), intoId: z.uuid() });
const deleteSchema = z.object({ id: z.uuid() });

export const categoriesRoutes = new Hono<AppContext>()
  .get('/list', authMiddleware, async (c) => {
    return c.json(await listFinanceCategories(c.get('auth')!.userId));
  })
  .post('/create', authMiddleware, zValidator('json', createSchema), async (c) => {
    return c.json(await createFinanceCategory(c.get('auth')!.userId, c.req.valid('json').name));
  })
  .post('/rename', authMiddleware, zValidator('json', renameSchema), async (c) => {
    return c.json(await renameFinanceCategory(c.get('auth')!.userId, c.req.valid('json')));
  })
  .post('/merge', authMiddleware, zValidator('json', mergeSchema), async (c) => {
    return c.json(await mergeFinanceCategories(c.get('auth')!.userId, c.req.valid('json')));
  })
  .post('/delete', authMiddleware, zValidator('json', deleteSchema), async (c) => {
    return c.json(await deleteFinanceCategory(c.get('auth')!.userId, c.req.valid('json').id));
  });
