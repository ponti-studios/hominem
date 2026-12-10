import { Hono } from 'hono';
import { z } from 'zod';

import {
  FINANCE_TRANSACTION_PAGE_DEFAULT_LIMIT,
  FINANCE_TRANSACTION_PAGE_MAX_LIMIT,
} from '../../application/finance.pagination';
import { searchTransactions } from '../../application/finance.service';
import {
  fileUncategorized,
  listUncategorizedGroups,
  unfileTransactions,
} from '../../application/finance.sort.service';
import {
  listFinanceTransactionOptions,
  dismissFinanceTransfer,
  pairFinanceTransfers,
  restoreFinanceTransfer,
  unlinkFinanceTransfer,
  updateFinanceTransaction,
  updateFinanceTransactions,
} from '../../application/finance.transactions-management.service';
import { authMiddleware, type AppContext } from '../middleware/auth';
import { zValidator } from '../validator';

const transactionListSchema = z
  .object({
    accountId: z.string().uuid().optional(),
    accountIds: z
      .union([z.string().uuid(), z.array(z.string().uuid())])
      .transform((v) => (Array.isArray(v) ? v : [v]))
      .optional(),
    dateFrom: z.string().optional(),
    dateTo: z.string().optional(),
    categoryName: z.string().min(1).optional(),
    uncategorizedOnly: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
    transactionType: z.enum(['income', 'expense', 'transfer']).optional(),
    excluded: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(FINANCE_TRANSACTION_PAGE_MAX_LIMIT)
      .default(FINANCE_TRANSACTION_PAGE_DEFAULT_LIMIT),
    cursor: z
      .string()
      .min(1)
      .max(512)
      .optional()
      .describe('The `nextCursor` from the previous page.'),
    tagIds: z
      .union([z.string().uuid(), z.array(z.string().uuid())])
      .transform((v) => (Array.isArray(v) ? v : [v]))
      .optional(),
    tagNames: z
      .union([z.string().min(1), z.array(z.string().min(1))])
      .transform((v) => (Array.isArray(v) ? v : [v]))
      .optional(),
  })
  .extend({
    account: z.string().uuid().optional(),
    sortBy: z.string().optional(),
    sortDirection: z
      .enum(['asc', 'desc'])
      .or(z.array(z.enum(['asc', 'desc'])))
      .optional(),
    description: z.string().optional(),
    search: z.string().optional(),
    min: z.string().optional(),
    max: z.string().optional(),
  });

const transactionUpdateSchema = z.object({
  id: z.string().uuid(),
  data: z.object({
    accountId: z.string().uuid().optional(),
    amount: z.union([z.number(), z.string()]).optional(),
    description: z.string().nullable().optional(),
    category: z.string().nullable().optional(),
    categoryId: z.string().uuid().nullable().optional(),
    date: z.string().optional(),
    merchantName: z.string().nullable().optional(),
    tagIds: z.array(z.string().uuid()).optional(),
    notes: z.string().nullable().optional(),
    excluded: z.boolean().optional(),
  }),
});

const transactionBatchSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(5000),
  action: z.discriminatedUnion('action', [
    z.object({
      action: z.literal('category'),
      categoryId: z.string().uuid(),
      tagIds: z.array(z.string().uuid()).optional(),
    }),
    z.object({ action: z.literal('tags'), tagIds: z.array(z.string().uuid()) }),
    z.object({ action: z.literal('merchant'), value: z.string().max(200).nullable() }),
    z.object({ action: z.literal('notes'), value: z.string().max(2000).nullable() }),
    z.object({ action: z.literal('exclude') }),
    z.object({ action: z.literal('restore') }),
    z.object({ action: z.literal('move'), accountId: z.string().uuid() }),
    z.object({ action: z.literal('delete') }),
  ]),
});
const sortFileSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(2000),
  categoryId: z.string().uuid(),
});
const sortUndoSchema = z.object({
  categoryId: z.string().uuid(),
  previous: z
    .array(
      z.object({
        id: z.string().uuid(),
        categoryId: z.string().uuid().nullable(),
        categorySetBy: z.enum(['person', 'rule', 'import']).nullable(),
      }),
    )
    .min(1)
    .max(2000),
});
const transferPairSchema = z.object({ ids: z.array(z.string().uuid()).length(2) });
const transferUnlinkSchema = z.object({
  id: z.string().uuid(),
  /** Legs that were already marked as transfers before they were linked, so they stay that way. */
  keepAsTransfer: z.array(z.string().uuid()).max(2).optional(),
});

export const transactionsRoutes = new Hono<AppContext>()
  .get('/options', authMiddleware, async (c) =>
    c.json(await listFinanceTransactionOptions(c.get('auth')!.userId)),
  )
  .get('/list', authMiddleware, zValidator('query', transactionListSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const input = c.req.valid('query');
    const accountId = input.accountId ?? input.account;
    const result = await searchTransactions(userId, {
      accountIds: input.accountIds?.length ? input.accountIds : accountId ? [accountId] : [],
      dateFrom: input.dateFrom,
      dateTo: input.dateTo,
      categoryName: input.categoryName,
      uncategorizedOnly: input.uncategorizedOnly,
      transactionType: input.transactionType,
      excluded: input.excluded,
      text: input.description,
      ...(input.search && !input.description ? { text: input.search } : {}),
      ...(input.min !== undefined && Number.isFinite(Number(input.min))
        ? { amountMin: Number(input.min) }
        : {}),
      ...(input.max !== undefined && Number.isFinite(Number(input.max))
        ? { amountMax: Number(input.max) }
        : {}),
      tagIds: input.tagIds,
      tagNames: input.tagNames,
      limit: input.limit,
      cursor: input.cursor,
    });
    return c.json(
      {
        data: result.data.map((row) => ({
          id: row.id,
          userId: row.userId,
          accountId: row.accountId,
          amount: row.amount,
          description: row.description,
          postedOn: row.postedOn,
          merchantName: row.merchantName,
          currencyCode: row.currencyCode,
          accountName: row.accountName,
          transactionType: row.transactionType,
          categoryId: row.categoryId,
          categoryName: row.categoryName,
          tags: row.tags,
          notes: row.notes,
          counterpartId: row.counterpartId,
          recurring: row.recurring,
          pending: row.pending,
          excluded: row.excluded,
          source: row.source,
        })),
        filteredCount: result.filteredCount,
        totalUserCount: result.totalUserCount,
        nextCursor: result.nextCursor,
      },
      200,
    );
  })
  .post('/update', authMiddleware, zValidator('json', transactionUpdateSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const { id, data } = c.req.valid('json');
    return c.json(await updateFinanceTransaction(userId, id, data));
  })
  .post('/batch', authMiddleware, zValidator('json', transactionBatchSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const { ids, action } = c.req.valid('json');
    return c.json(await updateFinanceTransactions(userId, ids, action));
  })
  .get('/sort', authMiddleware, async (c) =>
    c.json(await listUncategorizedGroups(c.get('auth')!.userId)),
  )
  .post('/sort', authMiddleware, zValidator('json', sortFileSchema), async (c) => {
    const { ids, categoryId } = c.req.valid('json');
    return c.json(await fileUncategorized(c.get('auth')!.userId, ids, categoryId));
  })
  .post('/sort/undo', authMiddleware, zValidator('json', sortUndoSchema), async (c) => {
    const { categoryId, previous } = c.req.valid('json');
    return c.json(await unfileTransactions(c.get('auth')!.userId, categoryId, previous));
  })
  .post('/transfer/pair', authMiddleware, zValidator('json', transferPairSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    return c.json(await pairFinanceTransfers(userId, c.req.valid('json').ids));
  })
  .post('/transfer/dismiss', authMiddleware, zValidator('json', transferPairSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    return c.json(await dismissFinanceTransfer(userId, c.req.valid('json').ids));
  })
  .post('/transfer/restore', authMiddleware, zValidator('json', transferPairSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    return c.json(await restoreFinanceTransfer(userId, c.req.valid('json').ids));
  })
  .post('/transfer/unlink', authMiddleware, zValidator('json', transferUnlinkSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const { id, keepAsTransfer } = c.req.valid('json');
    return c.json(await unlinkFinanceTransfer(userId, id, keepAsTransfer));
  });
