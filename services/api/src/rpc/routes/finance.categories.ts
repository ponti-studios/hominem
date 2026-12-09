import { db } from '@hominem/db/core';
import { FinanceCategoryRepository } from '@hominem/db/finance';
import {
  createOrGetFinanceCategory,
  deleteUnusedFinanceCategory,
  mergeFinanceCategories,
} from '@hominem/finance-services';
import { Hono } from 'hono';
import { z } from 'zod';

import { ValidationError } from '../../errors';
import { financeCategoryNameSchema } from '../../schemas/finance.schema';
import { NotFoundError } from '../errors';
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
    const userId = c.get('auth')!.userId;
    const rows = await db
      .selectFrom('app.financeCategories as category')
      .leftJoin('app.financeTransactions as t', (join) =>
        join.onRef('t.categoryId', '=', 'category.id').onRef('t.userId', '=', 'category.userId'),
      )
      .select(['category.id', 'category.name'])
      .select((eb) => eb.fn.count<string>('t.id').as('transactionCount'))
      .where('category.userId', '=', userId)
      .groupBy(['category.id', 'category.name'])
      .orderBy('category.name', 'asc')
      .orderBy('category.id', 'asc')
      .execute();

    return c.json({
      categories: rows.map((row) => ({
        id: row.id,
        name: row.name,
        transactionCount: Number(row.transactionCount),
      })),
    });
  })
  .post('/create', authMiddleware, zValidator('json', createSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const result = await createOrGetFinanceCategory(userId, c.req.valid('json').name);
    if (!result.created) throw new ValidationError(`You already have "${result.name}".`);
    return c.json({ id: result.id, name: result.name });
  })
  .post('/rename', authMiddleware, zValidator('json', renameSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const input = c.req.valid('json');
    const result = await FinanceCategoryRepository.rename(db, userId, input.id, input.name);
    if (result.reason === 'unknown_category') throw new NotFoundError('Category not found');
    if (result.reason === 'protected_category') {
      throw new ValidationError('Uncategorized cannot be renamed.');
    }
    if (result.reason === 'name_taken') {
      throw new ValidationError('Another category has that name. Merge the two instead.');
    }
    return c.json({ id: result.id, name: result.name });
  })
  .post('/merge', authMiddleware, zValidator('json', mergeSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const { fromIds, intoId } = c.req.valid('json');
    if (fromIds.includes(intoId)) {
      throw new ValidationError('Pick a different category to merge into.');
    }
    // All the sources in one go, so a merge happens completely or not at all.
    const result = await mergeFinanceCategories(userId, { from: fromIds, into: intoId });
    if (result.reason === 'unknown_category') throw new NotFoundError('Category not found');
    if (result.reason) throw new ValidationError('These categories cannot be merged.');
    return c.json({ transactionsMoved: result.transactionsReassigned });
  })
  .post('/delete', authMiddleware, zValidator('json', deleteSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const result = await deleteUnusedFinanceCategory(userId, c.req.valid('json').id);
    if (result.reason === 'unknown_category') throw new NotFoundError('Category not found');
    if (result.reason === 'category_protected') {
      throw new ValidationError('Uncategorized cannot be deleted.');
    }
    if (result.reason === 'category_in_use') {
      throw new ValidationError('This category is in use. Merge it into another one instead.');
    }
    return c.json({ success: true });
  });
