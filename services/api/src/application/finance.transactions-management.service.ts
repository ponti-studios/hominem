import { createHash, randomUUID } from 'node:crypto';

import { db, runInTransaction, sql } from '@hominem/db/core';
import { FinanceRulingRepository } from '@hominem/db/finance';
import { normalizeRulingMerchant } from '@hominem/finance-services/rulings';
import { refreshTransactionMoney } from '@hominem/finance-services/transaction-money';
import {
  createTransaction,
  getTransactionTagIds,
  replaceTransactionTags,
} from '@hominem/finance-services/transactions';

import { NotFoundError, ValidationError } from '../errors';
import { rulingRulebookSchema } from '../schemas/finance.rulings.schema';
import { searchTransactions } from './finance.service';

type BatchAction =
  | { action: 'category'; categoryId: string; tagIds?: string[] }
  | { action: 'tags'; tagIds: string[] }
  | { action: 'merchant'; value: string | null }
  | { action: 'notes'; value: string | null }
  | { action: 'exclude' | 'restore' }
  | { action: 'move'; accountId: string }
  | { action: 'delete' };

async function assertRows(userId: string, ids: string[]) {
  const rows = await db
    .selectFrom('app.financeTransactions')
    .select([
      'id',
      'merchantName',
      'description',
      'counterpartId',
      'currencyCode',
      'accountId',
      'amount',
    ])
    .where('userId', '=', userId)
    .where('id', 'in', ids)
    .execute();
  if (rows.length !== new Set(ids).size)
    throw new ValidationError('One or more transactions were not found.');
  return rows;
}

async function updateMerchantRules(
  trx: Parameters<typeof FinanceRulingRepository.latestRulebook>[0],
  userId: string,
  merchants: string[],
  category: string,
  tags: string[],
) {
  const [latest, options] = await Promise.all([
    FinanceRulingRepository.latestRulebook(trx, userId),
    FinanceRulingRepository.listOptions(trx, userId),
  ]);
  const base = latest
    ? rulingRulebookSchema.parse(latest.contents)
    : {
        categories: [],
        tags: [],
        merchantRules: [],
        categoryRules: [],
        tagRules: [],
        coffeePatterns: [],
      };
  const rules = merchants.map((merchant) => ({ merchant, category, tags }));
  const keys = new Set(rules.map((rule) => normalizeRulingMerchant(rule.merchant)));
  const contents = {
    ...base,
    categories: [...new Set([...base.categories, ...options.categories.map(({ name }) => name)])],
    tags: [...new Set([...base.tags, ...options.tags.map(({ name }) => name)])],
    merchantRules: [
      ...base.merchantRules.filter((rule) => !keys.has(normalizeRulingMerchant(rule.merchant))),
      ...rules,
    ],
  };
  const fingerprint = createHash('sha256').update(JSON.stringify(contents)).digest('hex');
  await FinanceRulingRepository.saveLiveRulebook(trx, userId, fingerprint, contents);
}

export async function updateFinanceTransactions(userId: string, ids: string[], input: BatchAction) {
  const rows = await assertRows(userId, ids);
  const uniqueIds = [...new Set(ids)];
  const uniqueIdSet = new Set(uniqueIds);
  if (input.action === 'move') {
    const account = await db
      .selectFrom('app.financeAccounts')
      .select(['id', 'currencyCode', 'allowedCurrencies'])
      .where('id', '=', input.accountId)
      .where('userId', '=', userId)
      .executeTakeFirst();
    if (!account) throw new ValidationError('Account not found.');
    const allowed = new Set(
      [account.currencyCode, ...account.allowedCurrencies].map((code) => code.toUpperCase()),
    );
    if (rows.some((row) => !allowed.has(row.currencyCode.toUpperCase())))
      throw new ValidationError('Currency mismatch.');
    const counterpartIds = rows.flatMap((row) => (row.counterpartId ? [row.counterpartId] : []));
    const counterparts = counterpartIds.length
      ? await db
          .selectFrom('app.financeTransactions')
          .select(['id', 'accountId'])
          .where('userId', '=', userId)
          .where('id', 'in', counterpartIds)
          .execute()
      : [];
    const counterpartAccounts = new Map(
      counterparts.map(({ id, accountId: existingAccountId }) => [id, existingAccountId]),
    );
    if (
      rows.some(
        (row) => row.counterpartId && counterpartAccounts.get(row.counterpartId) === account.id,
      )
    ) {
      throw new ValidationError(
        'Moving this transaction would place both sides of its transfer in one account.',
      );
    }
    if (rows.some((row) => row.counterpartId && uniqueIdSet.has(row.counterpartId))) {
      throw new ValidationError('Move one side of a linked transfer at a time.');
    }
  }
  if (input.action === 'category') {
    const category = await db
      .selectFrom('app.financeCategories')
      .select(['id', 'name'])
      .where('id', '=', input.categoryId)
      .where('userId', '=', userId)
      .executeTakeFirst();
    if (!category) throw new ValidationError('Category not found.');
    if (input.tagIds?.length) {
      const tags = await db
        .selectFrom('app.tags')
        .select('id')
        .where('ownerUserid', '=', userId)
        .where('id', 'in', input.tagIds)
        .execute();
      if (tags.length !== new Set(input.tagIds).size)
        throw new ValidationError('One or more tags were not found.');
    }
    return runInTransaction(async (trx) => {
      const tagNames = input.tagIds?.length
        ? (
            await trx
              .selectFrom('app.tags')
              .select('name')
              .where('ownerUserid', '=', userId)
              .where('id', 'in', input.tagIds)
              .execute()
          ).map(({ name }) => name)
        : [];
      // A category change on its own leaves the tags alone.
      const replacementTags = input.tagIds ? tagNames : undefined;
      let idIndex = 0;
      while (idIndex < uniqueIds.length) {
        const id = uniqueIds[idIndex]!;
        idIndex += 1;
        await FinanceRulingRepository.applyClassification(
          trx,
          userId,
          id,
          category.name,
          replacementTags,
        );
      }
      const byMerchant = new Map<string, string>();
      for (const row of rows) {
        const merchant = row.merchantName?.trim() || row.description?.trim();
        if (merchant) byMerchant.set(normalizeRulingMerchant(merchant), merchant);
      }
      await updateMerchantRules(trx, userId, [...byMerchant.values()], category.name, tagNames);
      return { updated: uniqueIds.length };
    });
  }
  return runInTransaction(async (trx) => {
    if (input.action === 'tags') {
      const tags = await trx
        .selectFrom('app.tags')
        .select('id')
        .where('ownerUserid', '=', userId)
        .where('id', 'in', input.tagIds)
        .execute();
      if (tags.length !== new Set(input.tagIds).size)
        throw new ValidationError('One or more tags were not found.');
      // Claim the rows first: this locks them, so an import can't change tags underneath us.
      await trx
        .updateTable('app.financeTransactions')
        .set({ tagsSetBy: 'person' })
        .where('userId', '=', userId)
        .where('id', 'in', uniqueIds)
        .execute();
      for (const id of uniqueIds) {
        await trx
          .deleteFrom('app.tagAssignments')
          .where('entityTable', '=', sql<string>`'app.finance_transactions'::regclass`)
          .where('entityId', '=', id)
          .execute();
        for (const tagId of input.tagIds)
          await trx
            .insertInto('app.tagAssignments')
            .values({
              id: randomUUID(),
              tagId,
              entityTable: 'app.finance_transactions',
              entityId: id,
            })
            .execute();
      }
    } else if (input.action === 'merchant') {
      await trx
        .updateTable('app.financeTransactions')
        .set({ merchantName: input.value })
        .where('userId', '=', userId)
        .where('id', 'in', uniqueIds)
        .execute();
    } else if (input.action === 'notes') {
      await trx
        .updateTable('app.financeTransactions')
        .set({ notes: input.value, notesSetBy: 'person' })
        .where('userId', '=', userId)
        .where('id', 'in', uniqueIds)
        .execute();
    } else if (input.action === 'exclude' || input.action === 'restore') {
      await trx
        .updateTable('app.financeTransactions')
        .set({ excluded: input.action === 'exclude' })
        .where('userId', '=', userId)
        .where('id', 'in', uniqueIds)
        .execute();
    } else if (input.action === 'move') {
      await trx
        .updateTable('app.financeTransactions')
        .set({ accountId: input.accountId })
        .where('userId', '=', userId)
        .where('id', 'in', uniqueIds)
        .execute();
      await refreshTransactionMoney(uniqueIds, trx);
    } else if (input.action === 'delete') {
      await trx
        .updateTable('app.financeTransactions')
        .set({ counterpartId: null })
        .where('userId', '=', userId)
        .where('counterpartId', 'in', uniqueIds)
        .execute();
      await trx
        .deleteFrom('app.financeTransactions')
        .where('userId', '=', userId)
        .where('id', 'in', uniqueIds)
        .execute();
    }
    return { updated: uniqueIds.length };
  });
}

export async function getFinanceTransaction(userId: string, id: string) {
  const { data } = await searchTransactions(userId, { id, limit: 1 });
  const [transaction] = data;
  if (!transaction) throw new NotFoundError('Transaction not found');
  return transaction;
}

/** A transaction typed in by hand, in its account's own currency. */
export async function createFinanceTransaction(
  userId: string,
  input: {
    accountId: string;
    amount: number;
    categoryId?: string | null;
    date: string;
    description: string;
    notes?: string | null;
  },
) {
  const account = await db
    .selectFrom('app.financeAccounts')
    .select('currencyCode')
    .where('id', '=', input.accountId)
    .where('userId', '=', userId)
    .executeTakeFirst();
  if (!account) throw new NotFoundError('Account not found');
  if (input.categoryId) {
    const category = await db
      .selectFrom('app.financeCategories')
      .select('id')
      .where('id', '=', input.categoryId)
      .where('userId', '=', userId)
      .executeTakeFirst();
    if (!category) throw new NotFoundError('Category not found');
  }
  const { id } = await createTransaction({
    userId,
    accountId: input.accountId,
    amount: input.amount,
    currencyCode: account.currencyCode,
    description: input.description,
    postedOn: input.date,
    ...(input.categoryId ? { categoryId: input.categoryId, categorySetBy: 'person' } : {}),
    ...(input.notes ? { notes: input.notes, notesSetBy: 'person' } : {}),
  });
  return { id };
}

interface TransactionEdit {
  accountId?: string;
  amount?: number | string;
  description?: string | null;
  categoryId?: string | null;
  date?: string;
  merchantName?: string | null;
  tagIds?: string[];
  notes?: string | null;
  excluded?: boolean;
}

function sameIds(left: string[], right: string[]) {
  const ids = new Set(left);
  return ids.size === new Set(right).size && right.every((id) => ids.has(id));
}

/** One transaction's edit form. The row stays locked, so nothing changes between read and write. */
export async function updateFinanceTransaction(userId: string, id: string, data: TransactionEdit) {
  return db.transaction().execute(async (trx) => {
    const existing = await trx
      .selectFrom('app.financeTransactions')
      .selectAll()
      .where('id', '=', id)
      .where('userId', '=', userId)
      .forUpdate()
      .executeTakeFirst();
    if (!existing) throw new NotFoundError('Transaction not found');

    if (data.categoryId) {
      const category = await trx
        .selectFrom('app.financeCategories')
        .select('id')
        .where('id', '=', data.categoryId)
        .where('userId', '=', userId)
        .executeTakeFirst();
      if (!category) throw new NotFoundError('Category not found');
    }
    if (data.accountId && data.accountId !== existing.accountId) {
      const account = await trx
        .selectFrom('app.financeAccounts')
        .select(['id', 'currencyCode', 'allowedCurrencies'])
        .where('id', '=', data.accountId)
        .where('userId', '=', userId)
        .executeTakeFirst();
      if (!account) throw new NotFoundError('Account not found');
      if (
        ![account.currencyCode, ...account.allowedCurrencies].some(
          (code) => code.toUpperCase() === existing.currencyCode.toUpperCase(),
        )
      ) {
        throw new ValidationError('Account currency mismatch');
      }
      if (existing.counterpartId) {
        const counterpart = await trx
          .selectFrom('app.financeTransactions')
          .select('accountId')
          .where('userId', '=', userId)
          .where('id', '=', existing.counterpartId)
          .executeTakeFirst();
        if (counterpart?.accountId === account.id)
          throw new ValidationError('Transfer accounts must remain different');
      }
    }

    const amount =
      data.amount === undefined
        ? Number(existing.amount)
        : typeof data.amount === 'string'
          ? Number.parseFloat(data.amount)
          : data.amount;

    // Editors send fields back unchanged, so only a real change counts as a hand edit.
    const { categoryId, notes, tagIds } = data;
    const tagsChanged =
      tagIds !== undefined && !sameIds(tagIds, await getTransactionTagIds(id, userId, trx));

    const updated = await trx
      .updateTable('app.financeTransactions')
      .set({
        amount,
        // The sign only tells spending from income. Transfers and adjustments stay what they are.
        ...(existing.transactionType === 'transfer' || existing.transactionType === 'adjustment'
          ? {}
          : { transactionType: amount < 0 ? 'debit' : 'credit' }),
        ...(data.description !== undefined ? { description: data.description } : {}),
        ...(data.date !== undefined ? { postedOn: data.date } : {}),
        ...(data.accountId !== undefined ? { accountId: data.accountId } : {}),
        ...(data.merchantName !== undefined ? { merchantName: data.merchantName } : {}),
        ...(notes === undefined || (notes ?? '') === (existing.notes ?? '')
          ? {}
          : { notes, notesSetBy: 'person' }),
        ...(data.excluded !== undefined ? { excluded: data.excluded } : {}),
        ...(categoryId === undefined || categoryId === existing.categoryId
          ? {}
          : { categoryId, categorySetBy: 'person' }),
        ...(tagsChanged ? { tagsSetBy: 'person' } : {}),
      })
      .where('id', '=', id)
      .where('userId', '=', userId)
      .returningAll()
      .executeTakeFirstOrThrow();

    await refreshTransactionMoney([id], trx);
    if (tagIds && tagsChanged) await replaceTransactionTags(id, userId, tagIds, trx);

    return {
      id: updated.id,
      userId: updated.userId,
      accountId: updated.accountId,
      amount: updated.amount ? Number(updated.amount) : 0,
      description: updated.description ?? null,
      postedOn: updated.postedOn ? String(updated.postedOn) : '',
      merchantName: updated.merchantName ?? null,
      currencyCode: updated.currencyCode,
    };
  });
}

export async function pairFinanceTransfers(userId: string, ids: string[]) {
  if (new Set(ids).size !== 2)
    throw new ValidationError('Select exactly two transactions to link as a transfer.');
  const rows = await assertRows(userId, ids);
  const [first, second] = rows;
  if (!first || !second || first.id === second.id)
    throw new ValidationError('Select two different transactions.');
  if (first.currencyCode !== second.currencyCode || Number(first.amount) !== -Number(second.amount))
    throw new ValidationError('Transfer amounts and currencies must match.');
  if (first.accountId === second.accountId)
    throw new ValidationError('Transfers must belong to different accounts.');
  if (first.counterpartId || second.counterpartId)
    throw new ValidationError('Unlink existing transfer pairs first.');
  await runInTransaction(async (trx) => {
    await trx
      .updateTable('app.financeTransactions')
      .set({ counterpartId: second.id, transactionType: 'transfer' })
      .where('userId', '=', userId)
      .where('id', '=', first.id)
      .execute();
    await trx
      .updateTable('app.financeTransactions')
      .set({ counterpartId: first.id, transactionType: 'transfer' })
      .where('userId', '=', userId)
      .where('id', '=', second.id)
      .execute();
  });
  return { linked: ids };
}

/** "No, that wasn't me moving money." The transfer finder never suggests this pair again. */
export async function dismissFinanceTransfer(userId: string, ids: string[]) {
  if (new Set(ids).size !== 2) throw new ValidationError('Select exactly two transactions.');
  await assertRows(userId, ids);
  const [firstTransactionId = '', secondTransactionId = ''] = [...ids].sort();
  await db
    .insertInto('app.financeTransferDismissals')
    .values({ userId, firstTransactionId, secondTransactionId })
    .onConflict((conflict) =>
      conflict.columns(['firstTransactionId', 'secondTransactionId']).doNothing(),
    )
    .execute();
  return { dismissed: ids };
}

/** Takes back a "no", so the pair can be asked about again. */
export async function restoreFinanceTransfer(userId: string, ids: string[]) {
  if (new Set(ids).size !== 2) throw new ValidationError('Select exactly two transactions.');
  await assertRows(userId, ids);
  const [firstTransactionId = '', secondTransactionId = ''] = [...ids].sort();
  await db
    .deleteFrom('app.financeTransferDismissals')
    .where('userId', '=', userId)
    .where('firstTransactionId', '=', firstTransactionId)
    .where('secondTransactionId', '=', secondTransactionId)
    .execute();
  return { restored: ids };
}

export async function unlinkFinanceTransfer(
  userId: string,
  id: string,
  keepAsTransfer: string[] = [],
) {
  const keepAsTransferSet = new Set(keepAsTransfer);
  return runInTransaction(async (trx) => {
    const row = await trx
      .selectFrom('app.financeTransactions')
      .select(['id', 'counterpartId', 'amount'])
      .where('userId', '=', userId)
      .where('id', '=', id)
      .executeTakeFirst();
    if (!row) throw new ValidationError('Transaction not found.');
    if (!row.counterpartId) return { unlinked: false };
    const ids = [id, row.counterpartId];
    const paired = await trx
      .selectFrom('app.financeTransactions')
      .select(['id', 'amount'])
      .where('userId', '=', userId)
      .where('id', 'in', ids)
      .execute();
    let pairedIndex = 0;
    while (pairedIndex < paired.length) {
      const transaction = paired[pairedIndex]!;
      pairedIndex += 1;
      await trx
        .updateTable('app.financeTransactions')
        .set({
          counterpartId: null,
          transactionType: keepAsTransferSet.has(transaction.id)
            ? 'transfer'
            : Number(transaction.amount) < 0
              ? 'debit'
              : 'credit',
        })
        .where('userId', '=', userId)
        .where('id', '=', transaction.id)
        .execute();
    }
    return { unlinked: true };
  });
}

export async function listFinanceTransactionOptions(userId: string) {
  return FinanceRulingRepository.listOptions(db, userId);
}
