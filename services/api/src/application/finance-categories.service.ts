import { db } from '@hominem/db/core';
import { NotFoundError, ValidationError } from '@hominem/db/errors';
import { FinanceCategoryRepository } from '@hominem/db/finance';
import {
  createOrGetFinanceCategory,
  deleteUnusedFinanceCategory,
  mergeFinanceCategories as mergeFinanceCategoriesInStore,
} from '@hominem/finance-services';

export async function listFinanceCategories(userId: string) {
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

  return {
    categories: rows.map((row) => ({
      id: row.id,
      name: row.name,
      transactionCount: Number(row.transactionCount),
    })),
  };
}

export async function createFinanceCategory(userId: string, name: string) {
  const result = await createOrGetFinanceCategory(userId, name);
  if (!result.created) throw new ValidationError(`You already have "${result.name}".`);
  return { id: result.id, name: result.name };
}

export async function renameFinanceCategory(userId: string, input: { id: string; name: string }) {
  const result = await FinanceCategoryRepository.rename(db, userId, input.id, input.name);
  if (result.reason === 'unknown_category') throw new NotFoundError('Category not found');
  if (result.reason === 'protected_category') {
    throw new ValidationError('Uncategorized cannot be renamed.');
  }
  if (result.reason === 'name_taken') {
    throw new ValidationError('Another category has that name. Merge the two instead.');
  }
  return { id: result.id, name: result.name };
}

export async function mergeFinanceCategories(
  userId: string,
  input: { fromIds: string[]; intoId: string },
) {
  if (input.fromIds.includes(input.intoId)) {
    throw new ValidationError('Pick a different category to merge into.');
  }
  // All the sources in one go, so a merge happens completely or not at all.
  const result = await mergeFinanceCategoriesInStore(userId, {
    from: input.fromIds,
    into: input.intoId,
  });
  if (result.reason === 'unknown_category') throw new NotFoundError('Category not found');
  if (result.reason) throw new ValidationError('These categories cannot be merged.');
  return { transactionsMoved: result.transactionsReassigned };
}

export async function deleteFinanceCategory(userId: string, id: string) {
  const result = await deleteUnusedFinanceCategory(userId, id);
  if (result.reason === 'unknown_category') throw new NotFoundError('Category not found');
  if (result.reason === 'category_protected') {
    throw new ValidationError('Uncategorized cannot be deleted.');
  }
  if (result.reason === 'category_in_use') {
    throw new ValidationError('This category is in use. Merge it into another one instead.');
  }
  return { success: true };
}
