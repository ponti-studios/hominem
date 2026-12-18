import { sql, type Selectable } from 'kysely';

import { NotFoundError, ValidationError } from '../../errors';
import type { DbHandle } from '../../transaction';
import type { AppFinanceBudgets } from '../../types/database';

type FinanceBudgetRow = Selectable<AppFinanceBudgets>;

export const FINANCE_BUDGET_CADENCES = ['weekly', 'monthly', 'quarterly', 'annual'] as const;

export type FinanceBudgetCadence = (typeof FINANCE_BUDGET_CADENCES)[number];

const PERIODS_PER_YEAR: Record<FinanceBudgetCadence, number> = {
  weekly: 52,
  monthly: 12,
  quarterly: 4,
  annual: 1,
};

const MAX_BUDGET_CENTS = 2_147_483_647;

export function budgetAmountInCadence(
  amountCents: number,
  sourceCadence: FinanceBudgetCadence,
  targetCadence: FinanceBudgetCadence,
): number {
  return Math.round(
    (amountCents * PERIODS_PER_YEAR[sourceCadence]) / PERIODS_PER_YEAR[targetCadence],
  );
}

const FINANCE_TRANSACTION_ENTITY_TABLE = 'app.finance_transactions';

export type FinanceBudgetRecord = {
  id: string;
  userId: string;
  categoryId: string;
  categoryName: string;
  tagId: string | null;
  tagName: string | null;
  amountCents: number;
  cadence: FinanceBudgetCadence;
  createdAt: string;
  updatedAt: string;
};

export type FinanceBudgetWriteInput = {
  categoryId: string;
  amountCents: number;
  cadence: FinanceBudgetCadence;
  tagId?: string | null;
};

export type FinanceBudgetPatch = {
  amountCents?: number;
  cadence?: FinanceBudgetCadence;
};

export type FinanceBudgetSpendRange = {
  categoryId: string;
  primaryCurrency: string;
  from: string;
  to: string;
  tagId?: string;
};

export type FinanceCategoryBudgetMerge = {
  budget: { amountCents: number; cadence: FinanceBudgetCadence } | null;
  tagBudgets: Array<{
    tagId: string;
    amountCents: number;
    cadence: FinanceBudgetCadence;
  }>;
  sourceBudgetCount: number;
  monthlyRunwayBudgets: Array<{ currencyCode: string; amountCents: number }>;
};

export type FinanceSpendTotal = {
  spentCents: number;
  uncountedForeignTransactionCount: number;
};

export type UncountedForeignTransaction = {
  id: string;
  postedOn: string;
  currencyCode: string;
  amountCents: number;
  merchantName: string | null;
  description: string | null;
};

type BudgetJoinRow = FinanceBudgetRow & { categoryName: string; tagName: string | null };

function toCurrencyCents(value: unknown): number {
  return Math.round(Number(value ?? 0) * 100);
}

function toCadence(value: string): FinanceBudgetCadence {
  const match = FINANCE_BUDGET_CADENCES.find((cadence) => cadence === value);
  if (!match) throw new Error(`Unknown finance budget cadence: ${value}`);
  return match;
}

function toBudget(row: BudgetJoinRow): FinanceBudgetRecord {
  return {
    id: row.id,
    userId: row.userId,
    categoryId: row.categoryId,
    categoryName: row.categoryName,
    tagId: row.tagId,
    tagName: row.tagName,
    amountCents: row.amountCents,
    cadence: toCadence(row.cadence),
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
  };
}

const BUDGET_COLUMNS = [
  'budget.id',
  'budget.userId',
  'budget.categoryId',
  'budget.tagId',
  'budget.amountCents',
  'budget.cadence',
  'budget.createdAt',
  'budget.updatedAt',
  'category.name as categoryName',
  'tag.name as tagName',
] as const;

function budgetsQuery(handle: DbHandle) {
  return handle
    .selectFrom('app.financeBudgets as budget')
    .innerJoin('app.financeCategories as category', 'category.id', 'budget.categoryId')
    .leftJoin('app.tags as tag', (join) =>
      join.onRef('tag.id', '=', 'budget.tagId').onRef('tag.ownerUserid', '=', 'budget.userId'),
    );
}

export const FinanceBudgetRepository = {
  async mergeCategories(
    handle: DbHandle,
    ownerUserId: string,
    targetCategoryId: string,
    sourceCategoryIds: string[],
    options?: { dryRun?: boolean },
  ): Promise<FinanceCategoryBudgetMerge> {
    if (sourceCategoryIds.length === 0) {
      return { budget: null, tagBudgets: [], sourceBudgetCount: 0, monthlyRunwayBudgets: [] };
    }

    if (!options?.dryRun) {
      for (const categoryId of [...sourceCategoryIds, targetCategoryId].sort()) {
        if (!(await FinanceBudgetRepository.lockCategory(handle, ownerUserId, categoryId))) {
          throw new ValidationError('A category disappeared while its budgets were being merged.', {
            ownerUserId,
            categoryId,
          });
        }
      }
    }

    const isUuid = (value: string) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
    const realCategoryIds = [...sourceCategoryIds, targetCategoryId].filter(isUuid);
    const budgets = realCategoryIds.length
      ? await handle
          .selectFrom('app.financeBudgets')
          .select(['id', 'categoryId', 'tagId', 'amountCents', 'cadence'])
          .where('userId', '=', ownerUserId)
          .where('categoryId', 'in', realCategoryIds)
          .execute()
      : [];
    const categoryBudgets = budgets.filter((budget) => budget.tagId === null);
    const nestedBudgets = budgets.filter((budget) => budget.tagId !== null);
    const target = categoryBudgets.find((budget) => budget.categoryId === targetCategoryId);
    const sourceBudgets = sourceCategoryIds.flatMap((categoryId) => {
      const budget = categoryBudgets.find((candidate) => candidate.categoryId === categoryId);
      return budget ? [budget] : [];
    });

    let mergedBudget: FinanceCategoryBudgetMerge['budget'] = target
      ? { amountCents: target.amountCents, cadence: toCadence(target.cadence) }
      : null;
    const mergedTagBudgets: FinanceCategoryBudgetMerge['tagBudgets'] = [];
    if (sourceBudgets.length > 0) {
      const cadence = mergedBudget?.cadence ?? toCadence(sourceBudgets[0]!.cadence);
      const sourceAmountCents = sourceBudgets.reduce(
        (total, budget) =>
          total + budgetAmountInCadence(budget.amountCents, toCadence(budget.cadence), cadence),
        0,
      );
      const amountCents = (target?.amountCents ?? 0) + sourceAmountCents;
      if (!Number.isSafeInteger(amountCents) || amountCents > MAX_BUDGET_CENTS) {
        throw new ValidationError('Merged budget exceeds the maximum supported amount.', {
          ownerUserId,
          targetCategoryId,
        });
      }

      mergedBudget = { amountCents, cadence };

      if (!options?.dryRun && target) {
        await handle
          .updateTable('app.financeBudgets')
          .set({ amountCents, updatedAt: new Date().toISOString() })
          .where('userId', '=', ownerUserId)
          .where('id', '=', target.id)
          .execute();
        await handle
          .deleteFrom('app.financeBudgets')
          .where('userId', '=', ownerUserId)
          .where('categoryId', 'in', sourceCategoryIds)
          .where('tagId', 'is', null)
          .execute();
      } else if (!options?.dryRun) {
        const first = sourceBudgets[0]!;
        await handle
          .updateTable('app.financeBudgets')
          .set({ categoryId: targetCategoryId, amountCents, updatedAt: new Date().toISOString() })
          .where('userId', '=', ownerUserId)
          .where('id', '=', first.id)
          .execute();
        await handle
          .deleteFrom('app.financeBudgets')
          .where('userId', '=', ownerUserId)
          .where(
            'categoryId',
            'in',
            sourceCategoryIds.filter((id) => id !== first.categoryId),
          )
          .where('tagId', 'is', null)
          .execute();
      }
    }

    const tagIds = [
      ...new Set(nestedBudgets.flatMap((budget) => (budget.tagId ? [budget.tagId] : []))),
    ].sort();
    for (const tagId of tagIds) {
      const targetTagBudget = nestedBudgets.find(
        (budget) => budget.categoryId === targetCategoryId && budget.tagId === tagId,
      );
      const sourceTagBudgets = sourceCategoryIds.flatMap((categoryId) => {
        const budget = nestedBudgets.find(
          (candidate) => candidate.categoryId === categoryId && candidate.tagId === tagId,
        );
        return budget ? [budget] : [];
      });
      const cadence = toCadence((targetTagBudget ?? sourceTagBudgets[0]!).cadence);
      const amountCents =
        (targetTagBudget?.amountCents ?? 0) +
        sourceTagBudgets.reduce(
          (total, budget) =>
            total + budgetAmountInCadence(budget.amountCents, toCadence(budget.cadence), cadence),
          0,
        );
      if (!Number.isSafeInteger(amountCents) || amountCents > MAX_BUDGET_CENTS) {
        throw new ValidationError('Merged tag budget exceeds the maximum supported amount.', {
          ownerUserId,
          targetCategoryId,
          tagId,
        });
      }
      mergedTagBudgets.push({ tagId, amountCents, cadence });

      if (targetTagBudget) {
        if (!options?.dryRun && sourceTagBudgets.length > 0) {
          await handle
            .updateTable('app.financeBudgets')
            .set({ amountCents, updatedAt: new Date().toISOString() })
            .where('userId', '=', ownerUserId)
            .where('id', '=', targetTagBudget.id)
            .execute();
          await handle
            .deleteFrom('app.financeBudgets')
            .where('userId', '=', ownerUserId)
            .where('categoryId', 'in', sourceCategoryIds)
            .where('tagId', '=', tagId)
            .execute();
        }
      } else if (!options?.dryRun && sourceTagBudgets.length > 0) {
        const first = sourceTagBudgets[0]!;
        await handle
          .updateTable('app.financeBudgets')
          .set({ categoryId: targetCategoryId, amountCents, updatedAt: new Date().toISOString() })
          .where('userId', '=', ownerUserId)
          .where('id', '=', first.id)
          .execute();
        await handle
          .deleteFrom('app.financeBudgets')
          .where('userId', '=', ownerUserId)
          .where('categoryId', 'in', sourceCategoryIds)
          .where('tagId', '=', tagId)
          .where('id', '!=', first.id)
          .execute();
      }
    }

    if (mergedTagBudgets.length > 0 && !mergedBudget) {
      throw new ValidationError('Nested tag budgets require a merged category budget.', {
        targetCategoryId,
      });
    }
    if (mergedBudget) {
      const tagBudgetSumCents = mergedTagBudgets.reduce(
        (sum, budget) =>
          sum + budgetAmountInCadence(budget.amountCents, budget.cadence, mergedBudget!.cadence),
        0,
      );
      if (tagBudgetSumCents > mergedBudget.amountCents) {
        throw new ValidationError(
          `Merged tag budgets total ${tagBudgetSumCents} cents (${mergedBudget.cadence}), which exceeds the merged category budget of ${mergedBudget.amountCents} cents. Nothing was merged.`,
          { targetCategoryId, tagBudgetSumCents, categoryBudgetCents: mergedBudget.amountCents },
        );
      }
    }

    const monthlyBudgets = realCategoryIds.length
      ? await handle
          .selectFrom('app.financeMonthlyBudgets')
          .select('currencyCode')
          .select((eb) => eb.fn.sum<string>('monthlyAmount').as('monthlyAmount'))
          .where('userId', '=', ownerUserId)
          .where('categoryId', 'in', realCategoryIds)
          .groupBy('currencyCode')
          .orderBy('currencyCode', 'asc')
          .execute()
      : [];
    const monthlyRunwayBudgets = monthlyBudgets.map((budget) => ({
      currencyCode: budget.currencyCode,
      amountCents: Math.round(Number(budget.monthlyAmount) * 100),
    }));

    if (options?.dryRun) {
      return {
        budget: mergedBudget,
        tagBudgets: mergedTagBudgets,
        sourceBudgetCount: sourceBudgets.length,
        monthlyRunwayBudgets,
      };
    }

    await sql`
      INSERT INTO app.finance_monthly_budgets (
        id, user_id, category_id, currency_code, monthly_amount, created_at, updated_at
      )
      SELECT uuidv7(), ${ownerUserId}, ${targetCategoryId}, currency_code,
        sum(monthly_amount), min(created_at), now()
      FROM app.finance_monthly_budgets
      WHERE user_id = ${ownerUserId}
        AND category_id = ANY(${sourceCategoryIds}::uuid[])
      GROUP BY currency_code
      ON CONFLICT (user_id, category_id, currency_code)
      DO UPDATE SET
        monthly_amount = app.finance_monthly_budgets.monthly_amount + EXCLUDED.monthly_amount,
        updated_at = now()
    `.execute(handle);

    await handle
      .deleteFrom('app.financeMonthlyBudgets')
      .where('userId', '=', ownerUserId)
      .where('categoryId', 'in', sourceCategoryIds)
      .execute();

    return {
      budget: mergedBudget,
      tagBudgets: mergedTagBudgets,
      sourceBudgetCount: sourceBudgets.length,
      monthlyRunwayBudgets,
    };
  },

  async list(handle: DbHandle, ownerUserId: string, limit = 50): Promise<FinanceBudgetRecord[]> {
    const rows = await budgetsQuery(handle)
      .select(BUDGET_COLUMNS)
      .where('budget.userId', '=', ownerUserId)
      .where('category.userId', '=', ownerUserId)
      .where('budget.tagId', 'is', null)
      .orderBy('category.name', 'asc')
      .limit(limit)
      .execute();
    return rows.map(toBudget);
  },

  async listByCategory(
    handle: DbHandle,
    ownerUserId: string,
    categoryId: string,
    limit?: number,
  ): Promise<FinanceBudgetRecord[]> {
    const query = budgetsQuery(handle)
      .select(BUDGET_COLUMNS)
      .where('budget.userId', '=', ownerUserId)
      .where('budget.categoryId', '=', categoryId)
      .where('category.userId', '=', ownerUserId)
      .orderBy(sql`budget.tag_id asc nulls first`);
    const rows = await (limit === undefined ? query : query.limit(limit)).execute();
    return rows.map(toBudget);
  },

  async get(
    handle: DbHandle,
    ownerUserId: string,
    id: string,
  ): Promise<FinanceBudgetRecord | null> {
    const row = await budgetsQuery(handle)
      .select(BUDGET_COLUMNS)
      .where('budget.id', '=', id)
      .where('budget.userId', '=', ownerUserId)
      .where('category.userId', '=', ownerUserId)
      .executeTakeFirst();
    return row ? toBudget(row) : null;
  },

  async getByCategory(
    handle: DbHandle,
    ownerUserId: string,
    categoryId: string,
  ): Promise<FinanceBudgetRecord | null> {
    const row = await budgetsQuery(handle)
      .select(BUDGET_COLUMNS)
      .where('budget.userId', '=', ownerUserId)
      .where('budget.categoryId', '=', categoryId)
      .where('budget.tagId', 'is', null)
      .where('category.userId', '=', ownerUserId)
      .executeTakeFirst();
    return row ? toBudget(row) : null;
  },

  async lockCategory(
    handle: DbHandle,
    ownerUserId: string,
    categoryId: string,
  ): Promise<{ id: string; name: string } | null> {
    const row = await handle
      .selectFrom('app.financeCategories')
      .select(['id', 'name'])
      .where('id', '=', categoryId)
      .where('userId', '=', ownerUserId)
      .forUpdate()
      .executeTakeFirst();
    return row ?? null;
  },

  async findCategory(
    handle: DbHandle,
    ownerUserId: string,
    categoryId: string,
  ): Promise<{ id: string; name: string } | null> {
    const row = await handle
      .selectFrom('app.financeCategories')
      .select(['id', 'name'])
      .where('id', '=', categoryId)
      .where('userId', '=', ownerUserId)
      .executeTakeFirst();
    return row ?? null;
  },

  async create(
    handle: DbHandle,
    ownerUserId: string,
    input: FinanceBudgetWriteInput,
  ): Promise<{ budget: FinanceBudgetRecord; created: boolean }> {
    const category = await FinanceBudgetRepository.findCategory(
      handle,
      ownerUserId,
      input.categoryId,
    );
    if (!category) throw new NotFoundError('Category not found');

    const tagId = input.tagId ?? null;
    if (tagId) {
      const tag = await handle
        .selectFrom('app.tags')
        .select('id')
        .where('id', '=', tagId)
        .where('ownerUserid', '=', ownerUserId)
        .executeTakeFirst();
      if (!tag) throw new NotFoundError('Tag not found');
    }

    const existing = await (
      tagId
        ? handle
            .selectFrom('app.financeBudgets')
            .select('id')
            .where('userId', '=', ownerUserId)
            .where('categoryId', '=', input.categoryId)
            .where('tagId', '=', tagId)
        : handle
            .selectFrom('app.financeBudgets')
            .select('id')
            .where('userId', '=', ownerUserId)
            .where('categoryId', '=', input.categoryId)
            .where('tagId', 'is', null)
    ).executeTakeFirst();

    if (existing) {
      await handle
        .updateTable('app.financeBudgets')
        .set({
          amountCents: input.amountCents,
          cadence: input.cadence,
          updatedAt: new Date().toISOString(),
        })
        .where('userId', '=', ownerUserId)
        .where('id', '=', existing.id)
        .execute();
    } else {
      await handle
        .insertInto('app.financeBudgets')
        .values({
          userId: ownerUserId,
          categoryId: input.categoryId,
          tagId,
          amountCents: input.amountCents,
          cadence: input.cadence,
        })
        .execute();
    }

    const budget = (
      await FinanceBudgetRepository.listByCategory(handle, ownerUserId, input.categoryId)
    ).find((candidate) => candidate.tagId === tagId);
    if (!budget) throw new NotFoundError('Budget not found');
    return { budget, created: !existing };
  },

  async replaceTagBudgets(
    handle: DbHandle,
    ownerUserId: string,
    categoryId: string,
    inputs: ReadonlyArray<{ tagId: string; amountCents: number; cadence: FinanceBudgetCadence }>,
  ): Promise<FinanceBudgetRecord[]> {
    const existing = await handle
      .selectFrom('app.financeBudgets')
      .select('tagId')
      .where('userId', '=', ownerUserId)
      .where('categoryId', '=', categoryId)
      .where('tagId', 'is not', null)
      .execute();
    const desired = new Set(inputs.map((input) => input.tagId));
    const removedTagIds = existing.flatMap((row) =>
      row.tagId && !desired.has(row.tagId) ? [row.tagId] : [],
    );
    if (removedTagIds.length > 0) {
      await handle
        .deleteFrom('app.financeBudgets')
        .where('userId', '=', ownerUserId)
        .where('categoryId', '=', categoryId)
        .where('tagId', 'in', removedTagIds)
        .execute();
    }

    for (const input of inputs) {
      await FinanceBudgetRepository.create(handle, ownerUserId, { categoryId, ...input });
    }
    return (await FinanceBudgetRepository.listByCategory(handle, ownerUserId, categoryId)).filter(
      (budget) => budget.tagId !== null,
    );
  },

  async update(
    handle: DbHandle,
    ownerUserId: string,
    id: string,
    patch: FinanceBudgetPatch,
  ): Promise<FinanceBudgetRecord | null> {
    const result = await handle
      .updateTable('app.financeBudgets')
      .set({ ...patch, updatedAt: new Date().toISOString() })
      .where('id', '=', id)
      .where('userId', '=', ownerUserId)
      .executeTakeFirst();
    if (Number(result.numUpdatedRows) === 0) return null;
    return FinanceBudgetRepository.get(handle, ownerUserId, id);
  },

  async remove(handle: DbHandle, ownerUserId: string, id: string): Promise<boolean> {
    const target = await handle
      .selectFrom('app.financeBudgets')
      .select(['categoryId', 'tagId'])
      .where('id', '=', id)
      .where('userId', '=', ownerUserId)
      .executeTakeFirst();
    if (!target) return false;
    const result = await handle
      .deleteFrom('app.financeBudgets')
      .where('userId', '=', ownerUserId)
      .$if(target.tagId === null, (query) => query.where('categoryId', '=', target.categoryId))
      .$if(target.tagId !== null, (query) => query.where('id', '=', id))
      .executeTakeFirst();
    return Number(result.numDeletedRows) > 0;
  },

  async getPrimaryCurrency(handle: DbHandle, ownerUserId: string): Promise<string | null> {
    const row = await handle
      .selectFrom('app.userProfiles')
      .select('primaryCurrency')
      .where('userId', '=', ownerUserId)
      .executeTakeFirst();
    return row?.primaryCurrency ?? null;
  },

  async setPrimaryCurrency(
    handle: DbHandle,
    ownerUserId: string,
    primaryCurrency: string,
  ): Promise<string> {
    const row = await handle
      .insertInto('app.userProfiles')
      .values({ userId: ownerUserId, primaryCurrency })
      .onConflict((conflict) =>
        conflict.column('userId').doUpdateSet({
          primaryCurrency,
          updatedAt: new Date().toISOString(),
        }),
      )
      .returning('primaryCurrency')
      .executeTakeFirst();
    if (!row) throw new NotFoundError('User profile not found');
    return row.primaryCurrency;
  },

  async getSpentTotal(
    handle: DbHandle,
    ownerUserId: string,
    range: FinanceBudgetSpendRange,
  ): Promise<FinanceSpendTotal> {
    const tagFilter = range.tagId
      ? sql<boolean>`exists (
          select 1 from app.tag_assignments ta
          where ta.entity_table = ${FINANCE_TRANSACTION_ENTITY_TABLE}::regclass
            and ta.entity_id = t.id
            and ta.tag_id = ${range.tagId}
            and ta.removed_at is null
        )`
      : sql<boolean>`true`;
    const row = await handle
      .selectFrom('app.financeTransactions as t')
      .select([
        sql<number>`coalesce(sum(
          CASE
            WHEN t.currency_code = ${range.primaryCurrency} THEN -t.amount
            WHEN t.settled_currency_code = ${range.primaryCurrency} THEN t.settled_amount
            ELSE 0
          END
        ), 0)`.as('spent'),
        sql<number>`count(*) FILTER (
          WHERE t.currency_code <> ${range.primaryCurrency}
            AND (t.settled_currency_code IS NULL OR t.settled_currency_code <> ${range.primaryCurrency})
        )`.as('uncountedCount'),
      ])
      .where('t.userId', '=', ownerUserId)
      .where('t.categoryId', '=', range.categoryId)
      .where('t.pending', '=', false)
      .where('t.excluded', '=', false)
      .where('t.transactionType', '!=', 'transfer')
      .where(sql<boolean>`t.amount < 0`)
      .where('t.postedOn', '>=', range.from)
      .where('t.postedOn', '<', range.to)
      .where(tagFilter)
      .executeTakeFirst();
    return {
      spentCents: toCurrencyCents(row?.spent),
      uncountedForeignTransactionCount: Number(row?.uncountedCount ?? 0),
    };
  },

  async getSpendByPeriod(
    handle: DbHandle,
    ownerUserId: string,
    range: FinanceBudgetSpendRange & { cadence: FinanceBudgetCadence },
  ): Promise<Map<string, number>> {
    const unit =
      range.cadence === 'weekly'
        ? 'week'
        : range.cadence === 'monthly'
          ? 'month'
          : range.cadence === 'quarterly'
            ? 'quarter'
            : 'year';
    const periodStart = sql<string>`date_trunc(${unit}, t.posted_on)::date::text`;
    const rows = await handle
      .selectFrom('app.financeTransactions as t')
      .select([
        periodStart.as('periodStart'),
        sql<number>`coalesce(sum(
          CASE
            WHEN t.currency_code = ${range.primaryCurrency} THEN -t.amount
            WHEN t.settled_currency_code = ${range.primaryCurrency} THEN t.settled_amount
            ELSE 0
          END
        ), 0)`.as('spent'),
      ])
      .where('t.userId', '=', ownerUserId)
      .where('t.categoryId', '=', range.categoryId)
      .where('t.pending', '=', false)
      .where('t.excluded', '=', false)
      .where('t.transactionType', '!=', 'transfer')
      .where(sql<boolean>`t.amount < 0`)
      .where('t.postedOn', '>=', range.from)
      .where('t.postedOn', '<', range.to)
      .groupBy(sql`1`)
      .execute();
    return new Map(rows.map((row) => [String(row.periodStart), toCurrencyCents(row.spent)]));
  },

  async listUncountedForeignTransactions(
    handle: DbHandle,
    ownerUserId: string,
    range: FinanceBudgetSpendRange,
    limit = 25,
  ): Promise<UncountedForeignTransaction[]> {
    const tagFilter = range.tagId
      ? sql<boolean>`exists (
          select 1 from app.tag_assignments ta
          where ta.entity_table = ${FINANCE_TRANSACTION_ENTITY_TABLE}::regclass
            and ta.entity_id = t.id
            and ta.tag_id = ${range.tagId}
            and ta.removed_at is null
        )`
      : sql<boolean>`true`;
    const rows = await handle
      .selectFrom('app.financeTransactions as t')
      .select([
        't.id',
        't.postedOn',
        't.currencyCode',
        't.amount',
        't.merchantName',
        't.description',
      ])
      .where('t.userId', '=', ownerUserId)
      .where('t.categoryId', '=', range.categoryId)
      .where('t.pending', '=', false)
      .where('t.excluded', '=', false)
      .where('t.transactionType', '!=', 'transfer')
      .where(sql<boolean>`t.amount < 0`)
      .where('t.postedOn', '>=', range.from)
      .where('t.postedOn', '<', range.to)
      .where(sql<boolean>`t.currency_code <> ${range.primaryCurrency}`)
      .where(
        sql<boolean>`(t.settled_currency_code IS NULL OR t.settled_currency_code <> ${range.primaryCurrency})`,
      )
      .where(tagFilter)
      .orderBy('t.postedOn', 'asc')
      .limit(limit)
      .execute();
    return rows.map((row) => ({
      id: row.id,
      postedOn: String(row.postedOn),
      currencyCode: row.currencyCode,
      amountCents: Math.round(Math.abs(Number(row.amount)) * 100),
      merchantName: row.merchantName,
      description: row.description,
    }));
  },
};
