import { db, runInTransaction, sql } from '@hominem/db/core';
import { FinanceRulingRepository } from '@hominem/db/finance';
import { normalizeRulingMerchant } from '@hominem/finance-services/rulings';

import { ValidationError } from '../errors';
import { rulingRulebookSchema } from '../schemas/finance.rulings.schema';

/** Enough to clear any real backlog; the rest show up once these are sorted. */
const ROW_CAP = 2000;
const SUGGESTIONS = 4;

const uncategorized = sql<boolean>`(c.id is null or lower(c.name) = 'uncategorized')`;
const merchantText = (row: { merchantName: string | null; description: string | null }) =>
  row.merchantName?.trim() || row.description?.trim() || 'No name';

const bump = (counts: Map<string, number>, key: string, by: number) =>
  counts.set(key, (counts.get(key) ?? 0) + by);
const mostFirst = (counts: Map<string, number> | undefined) =>
  [...(counts ?? [])].sort((a, b) => b[1] - a[1]).map(([id]) => id);

/**
 * Everything still waiting for a category, one group per merchant, biggest money first. Each group
 * guesses where it goes: what you picked for that merchant before, then what you use most
 * (Income first for money coming in).
 * Transfers, adjustments, hidden and pending rows have nothing to sort.
 */
export async function listUncategorizedGroups(userId: string) {
  const base = db
    .selectFrom('app.financeTransactions as t')
    .leftJoin('app.financeCategories as c', 'c.id', 't.categoryId')
    .where('t.userId', '=', userId);

  const [rows, history, options, latest] = await Promise.all([
    base
      .innerJoin('app.financeAccounts as a', 'a.id', 't.accountId')
      .select([
        't.id',
        't.amount',
        't.currencyCode',
        't.merchantName',
        't.description',
        'a.name as accountName',
        sql<string>`to_char(t.posted_on, 'YYYY-MM-DD')`.as('postedOn'),
      ])
      .where(uncategorized)
      .where('t.excluded', '=', false)
      .where('t.pending', '=', false)
      .where(sql<boolean>`coalesce(t.transaction_type, '') not in ('transfer', 'adjustment')`)
      .orderBy('t.postedOn', 'desc')
      .orderBy('t.id')
      .limit(ROW_CAP)
      .execute(),
    base
      .select(['t.merchantName', 't.description', 't.categoryId'])
      .select((eb) => eb.fn.countAll<string>().as('uses'))
      .where(sql<boolean>`not ${uncategorized}`)
      .groupBy(['t.merchantName', 't.description', 't.categoryId'])
      .execute(),
    FinanceRulingRepository.listOptions(db, userId),
    FinanceRulingRepository.latestRulebook(db, userId),
  ]);

  const categoryIds = new Set(options.categories.map(({ id }) => id));
  const overall = new Map<string, number>();
  const byMerchant = new Map<string, Map<string, number>>();
  for (const row of history) {
    if (!row.categoryId || !categoryIds.has(row.categoryId)) continue;
    const key = normalizeRulingMerchant(merchantText(row));
    const counts = byMerchant.get(key) ?? new Map<string, number>();
    byMerchant.set(key, counts);
    bump(counts, row.categoryId, Number(row.uses));
    bump(overall, row.categoryId, Number(row.uses));
  }

  const ruled = new Map<string, string>();
  const rulebook = rulingRulebookSchema.safeParse(latest?.contents);
  for (const rule of rulebook.success ? rulebook.data.merchantRules : []) {
    const id = options.categories.find(
      ({ name }) => name.toLowerCase() === rule.category.toLowerCase(),
    )?.id;
    if (id) ruled.set(normalizeRulingMerchant(rule.merchant), id);
  }

  const groups = new Map<
    string,
    { key: string; merchant: string; name: string; currencyCode: string; rows: typeof rows }
  >();
  for (const row of rows) {
    const name = merchantText(row);
    const merchant = normalizeRulingMerchant(name);
    // Two currencies never share a total.
    const key = `${merchant}|${row.currencyCode}`;
    const group = groups.get(key) ?? {
      key,
      merchant,
      name,
      currencyCode: row.currencyCode,
      rows: [],
    };
    group.rows.push(row);
    groups.set(key, group);
  }

  const common = [...mostFirst(overall), ...options.categories.map(({ id }) => id)];
  const income = options.categories.find(({ name }) => name.toLowerCase() === 'income')?.id;
  const size = (group: { rows: typeof rows }) =>
    group.rows.reduce((sum, row) => sum + Math.abs(Number(row.amount)), 0);

  return {
    categories: options.categories,
    groups: [...groups.values()]
      .sort((a, b) => size(b) - size(a))
      .map(({ key, merchant, name, currencyCode, rows: members }) => {
        const rule = ruled.get(merchant);
        const known = [...(rule ? [rule] : []), ...mostFirst(byMerchant.get(merchant))];
        // With nothing to go on, money coming in is probably income and money going out isn't.
        const incoming = members.every((row) => Number(row.amount) > 0);
        const fallback = incoming
          ? [...(income ? [income] : []), ...common]
          : common.filter((id) => id !== income);
        const guesses = [...known, ...fallback];
        return {
          key,
          name,
          currencyCode,
          suggestions: [...new Set(guesses)].slice(0, SUGGESTIONS),
          transactions: members.map((row) => ({
            id: row.id,
            postedOn: row.postedOn,
            amount: Number(row.amount),
            accountName: row.accountName,
          })),
        };
      }),
  };
}

/** Files these under a category, and says what they were so it can be undone. */
export async function fileUncategorized(userId: string, ids: string[], categoryId: string) {
  const uniqueIds = [...new Set(ids)];
  return runInTransaction(async (trx) => {
    const category = await trx
      .selectFrom('app.financeCategories')
      .select('id')
      .where('id', '=', categoryId)
      .where('userId', '=', userId)
      .executeTakeFirst();
    if (!category) throw new ValidationError('Category not found.');
    const previous = await trx
      .selectFrom('app.financeTransactions')
      .select(['id', 'categoryId', 'categorySetBy'])
      .where('userId', '=', userId)
      .where('id', 'in', uniqueIds)
      .forUpdate()
      .execute();
    if (previous.length !== uniqueIds.length)
      throw new ValidationError('One or more transactions were not found.');
    await trx
      .updateTable('app.financeTransactions')
      .set({ categoryId, categorySetBy: 'person' })
      .where('userId', '=', userId)
      .where('id', 'in', uniqueIds)
      .execute();
    return { categoryId, previous };
  });
}

/** Puts them back how they were. Anything re-filed since then is left alone. */
export async function unfileTransactions(
  userId: string,
  categoryId: string,
  previous: { id: string; categoryId: string | null; categorySetBy: string | null }[],
) {
  return runInTransaction(async (trx) => {
    const blank = await trx
      .selectFrom('app.financeCategories')
      .select('id')
      .where('userId', '=', userId)
      .where(sql<boolean>`lower(name) = 'uncategorized'`)
      .execute();
    const blankIds = new Set(blank.map(({ id }) => id));
    if (previous.some((row) => row.categoryId && !blankIds.has(row.categoryId)))
      throw new ValidationError('Category not found.');
    let restored = 0;
    for (const row of previous) {
      const result = await trx
        .updateTable('app.financeTransactions')
        .set({ categoryId: row.categoryId, categorySetBy: row.categorySetBy })
        .where('userId', '=', userId)
        .where('id', '=', row.id)
        .where('categoryId', '=', categoryId)
        .executeTakeFirst();
      restored += Number(result.numUpdatedRows);
    }
    return { restored };
  });
}
