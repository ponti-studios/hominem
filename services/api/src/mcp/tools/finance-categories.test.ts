import { db, sql } from '@hominem/db/core';
import {
  removeUsers,
  resetUsers,
  seedAccount,
  seedBudget,
  seedCategorizedRows,
  seedMonthlyBudgets,
  seedTransaction,
  seedTransactions,
} from '@hominem/finance-services/test/factory';
import { categoryByName } from '@hominem/finance-services/test/readers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { structuredContent } from '../../testkit/fixtures/mcp-content';
import { callTool, type McpToolResult } from '../tool-registry';
import './finance';

const userId = 'f20000e0-0000-4000-8000-000000000001';
const otherUserId = 'f20000e0-0000-4000-8000-000000000002';
const checkingId = 'f20000e1-0000-4000-8000-000000000001';

type CategoryRef = { id: string; name: string };
type CategoryBudgetMerge = {
  budget: { amount: number; cadence: string } | null;
  tagBudgets: Array<{ tagId: string; amount: number; cadence: string }>;
  sourceBudgetCount: number;
  monthlyRunwayBudgets: Array<{ currencyCode: string; amount: number }>;
};

type CategoryResult = {
  id?: string | null;
  name?: string;
  created?: boolean;
  deleted?: CategoryRef;
  dryRun?: boolean;
  transactionsReassigned?: number;
  category?: CategoryRef | null;
  removedCategory?: CategoryRef | null;
  removedCategories?: CategoryRef[];
  untaggedSources?: CategoryRef[];
  blockedRules?: Array<{ id: string; name: string; category: CategoryRef }>;
  totalsUnchanged?: boolean;
  budgetMerge?: CategoryBudgetMerge;
  currencyTotals?: Array<{ currencyCode: string; before: number; after: number }>;
  steps?: {
    preserveTags: {
      tags: Array<{
        category: CategoryRef;
        tag: { id: string | null; name: string };
        tagCreated: boolean;
        transactionsTagged: number;
      }>;
      transactionsTagged: number;
    };
    repointRules: { repointed: Array<{ id: string; name: string; category: CategoryRef }> };
    merge: {
      transactionsReassigned: number;
      removedCategories: CategoryRef[];
      budgetMerge?: CategoryBudgetMerge;
    };
  } | null;
  reason?: string | null;
  warnings?: string[];
};

type SearchResult = {
  transactions?: Array<{ id: string; categoryName?: string | null; tags?: string[] }>;
  count?: number;
};

type BreakdownResult = {
  category?: CategoryRef;
  currencyCode?: string | null;
  tags?: Array<{ tagId: string | null; tagName: string; spent: number; transactionCount: number }>;
  totals?: Array<{ currencyCode: string; spent: number; transactionCount: number }>;
  warnings?: string[];
};

type RuleResult = {
  rules?: Array<{ id: string; name: string; category: CategoryRef; matchPattern: string }>;
  count?: number;
  rule?: { id: string; name: string; category: CategoryRef } | null;
  deleted?: CategoryRef | null;
  reason?: string | null;
};

const content = structuredContent<CategoryResult>;

const searchContent = structuredContent<SearchResult>;

const breakdownContent = structuredContent<BreakdownResult>;

const ruleContent = structuredContent<RuleResult>;

beforeAll(async () => {
  await resetUsers(userId, otherUserId);
  await seedAccount({ id: checkingId, userId, name: 'Category Checking' });
});

afterAll(() => removeUsers(userId, otherUserId));

describe('finance_category_create', () => {
  it('returns repeatable results for sequential and concurrent category reads', async () => {
    await callTool(userId, 'finance_category_create', { name: 'Repeatable Category' });

    const sequential: McpToolResult[] = [];
    for (let index = 0; index < 3; index += 1) {
      sequential.push(await callTool(userId, 'finance_categories', {}));
    }
    expect(sequential.every((result) => !result.isError)).toBe(true);
    expect(sequential.map((result) => JSON.stringify(result))).toEqual([
      JSON.stringify(sequential[0]),
      JSON.stringify(sequential[0]),
      JSON.stringify(sequential[0]),
    ]);

    const concurrent = await Promise.all(
      Array.from({ length: 5 }, () => callTool(userId, 'finance_categories', {})),
    );
    expect(concurrent.every((result) => !result.isError)).toBe(true);
    expect(concurrent.map((result) => JSON.stringify(result))).toEqual(
      Array.from({ length: 5 }, () => JSON.stringify(sequential[0])),
    );
  });

  it('suggests starter names the user lacks, and stops suggesting one once it is created', async () => {
    const read = async () =>
      structuredContent<{ suggestions: string[]; categories: Array<{ name: string }> }>(
        await callTool(userId, 'finance_categories', {}),
      );
    const before = await read();
    expect(before.suggestions).toContain('Healthcare');
    expect(before.suggestions).not.toContain('Uncategorized');

    await callTool(userId, 'finance_category_create', { name: ' healthcare ' });

    const after = await read();
    expect(after.suggestions).not.toContain('Healthcare');
    expect((after.categories ?? []).map(({ name }) => name.trim().toLowerCase())).toContain(
      'healthcare',
    );
    // Another user's picks never change this user's suggestions.
    expect(
      structuredContent<{ suggestions: string[] }>(
        await callTool(otherUserId, 'finance_categories', {}),
      ).suggestions,
    ).toContain('Healthcare');
  });

  it('creates a category, then returns it on a case-insensitive re-create', async () => {
    const first = content(await callTool(userId, 'finance_category_create', { name: 'Groceries' }));
    expect(first.created).toBe(true);
    expect(first.id).toBeTruthy();

    const second = content(
      await callTool(userId, 'finance_category_create', { name: 'groceries' }),
    );
    expect(second.created).toBe(false);
    expect(second.id).toBe(first.id);

    const rows = await db
      .selectFrom('app.financeCategories')
      .select('id')
      .where('userId', '=', userId)
      .where(sql<boolean>`lower(name) = 'groceries'`)
      .execute();
    expect(rows).toHaveLength(1);
  });

  it('dryRun reports the outcome without writing', async () => {
    const wouldCreate = content(
      await callTool(userId, 'finance_category_create', { name: 'Dry Run Cat', dryRun: true }),
    );
    expect(wouldCreate).toMatchObject({
      created: true,
      id: expect.stringContaining('preview-category:'),
      dryRun: true,
    });
    expect(await categoryByName(userId, 'Dry Run Cat')).toBeUndefined();
  });

  it('composes create, merge and budget previews with a stable placeholder id', async () => {
    const source = content(
      await callTool(userId, 'finance_category_create', {
        name: 'Sequence Source',
        dryRun: true,
      }),
    );
    const created = content(
      await callTool(userId, 'finance_category_create', {
        name: 'Sequence Target',
        dryRun: true,
      }),
    );
    const repeated = content(
      await callTool(userId, 'finance_category_create', {
        name: 'Sequence Target',
        dryRun: true,
      }),
    );
    expect(created.id).toBe(repeated.id);

    const merged = content(
      await callTool(userId, 'finance_category_merge', {
        from: source.id!,
        into: created.id!,
        dryRun: true,
      }),
    );
    expect(merged.category).toEqual({ id: created.id, name: 'Sequence Target' });
    expect(merged.steps?.preserveTags.tags).toMatchObject([
      { category: { id: source.id, name: 'Sequence Source' }, transactionsTagged: 0 },
    ]);

    const budget = await callTool(userId, 'finance_budget_set', {
      categoryId: created.id!,
      amountCents: 25_000,
      cadence: 'monthly',
      tagBudgets: [],
      dryRun: true,
    });
    expect(budget.structuredContent).toMatchObject({
      dryRun: true,
      preview: { categoryId: created.id, categoryName: 'Sequence Target' },
    });
    expect(await categoryByName(userId, 'Sequence Source')).toBeUndefined();
    expect(await categoryByName(userId, 'Sequence Target')).toBeUndefined();
    await expect(
      db.selectFrom('app.financeBudgets').select('id').where('userId', '=', userId).execute(),
    ).resolves.toEqual([]);
  });
});

describe('finance_category_merge', () => {
  it('previews and merges category budgets using each source cadence', async () => {
    const source = content(
      await callTool(userId, 'finance_category_create', { name: 'Budget Merge Source' }),
    );
    const target = content(
      await callTool(userId, 'finance_category_create', { name: 'Budget Merge Target' }),
    );
    for (const budget of [
      { userId, categoryId: source.id!, amountCents: 1_200, cadence: 'weekly' },
      { userId, categoryId: target.id!, amountCents: 12_000, cadence: 'monthly' },
    ])
      await seedBudget(budget);
    await seedMonthlyBudgets([
      { userId, categoryId: source.id!, currencyCode: 'USD', monthlyAmount: '10.00' },
      { userId, categoryId: target.id!, currencyCode: 'USD', monthlyAmount: '50.00' },
    ]);

    const preview = content(
      await callTool(userId, 'finance_category_merge', {
        from: 'Budget Merge Source',
        into: 'Budget Merge Target',
        dryRun: true,
      }),
    );
    expect(preview.budgetMerge).toEqual({
      budget: { amount: 172, cadence: 'monthly' },
      tagBudgets: [],
      sourceBudgetCount: 1,
      monthlyRunwayBudgets: [{ currencyCode: 'USD', amount: 60 }],
    });
    expect(preview.warnings).toEqual([
      expect.stringContaining('External rule sources are not discoverable'),
    ]);

    const result = content(
      await callTool(userId, 'finance_category_merge', {
        from: 'Budget Merge Source',
        into: 'Budget Merge Target',
      }),
    );
    expect(result.budgetMerge).toEqual(preview.budgetMerge);
    expect(result.steps?.merge.budgetMerge).toEqual(preview.budgetMerge);
  });

  it('reassigns transactions and removes the source category', async () => {
    const source = content(
      await callTool(userId, 'finance_category_create', { name: 'Merge Source' }),
    );
    const target = content(
      await callTool(userId, 'finance_category_create', { name: 'Merge Target' }),
    );

    await seedTransactions(userId, [
      {
        id: 'f20000e2-0000-4000-8000-000000000001',
        accountId: checkingId,
        postedOn: '2026-06-01',
        description: 'Row one',
        amount: -1000,
        transactionType: 'debit',
        categoryId: source.id ?? '',
        externalId: 'cat-ext-1',
      },
      {
        id: 'f20000e2-0000-4000-8000-000000000002',
        accountId: checkingId,
        postedOn: '2026-06-02',
        description: 'Row two',
        amount: -2000,
        transactionType: 'debit',
        categoryId: source.id ?? '',
        externalId: 'cat-ext-2',
      },
    ]);

    const result = content(
      await callTool(userId, 'finance_category_merge', {
        from: 'Merge Source',
        into: 'Merge Target',
      }),
    );
    expect(result.reason).toBeNull();
    expect(result.transactionsReassigned).toBe(2);
    expect(result.category).toEqual({ id: target.id, name: 'Merge Target' });
    expect(result.removedCategory).toEqual({ id: source.id, name: 'Merge Source' });

    const remaining = await db
      .selectFrom('app.financeTransactions')
      .select('categoryId')
      .where('userId', '=', userId)
      .where('id', 'in', [
        'f20000e2-0000-4000-8000-000000000001',
        'f20000e2-0000-4000-8000-000000000002',
      ])
      .execute();
    expect(remaining.every((row) => row.categoryId === target.id)).toBe(true);

    expect(await categoryByName(userId, 'Merge Source')).toBeUndefined();
  });

  it('dryRun counts what would move without writing', async () => {
    const source = content(
      await callTool(userId, 'finance_category_create', { name: 'Dry Source' }),
    );
    await callTool(userId, 'finance_category_create', { name: 'Dry Target' });
    await seedTransaction({
      userId,
      id: 'f20000e2-0000-4000-8000-000000000003',
      accountId: checkingId,
      postedOn: '2026-06-03',
      description: 'Row three',
      amount: -300,
      transactionType: 'debit',
      categoryId: source.id ?? '',
      externalId: 'cat-ext-3',
    });

    const result = content(
      await callTool(userId, 'finance_category_merge', {
        from: 'Dry Source',
        into: 'Dry Target',
        dryRun: true,
      }),
    );
    expect(result.transactionsReassigned).toBe(1);
    expect(result.dryRun).toBe(true);
    expect(result.removedCategory).toBeNull();

    const row = await db
      .selectFrom('app.financeTransactions')
      .select('categoryId')
      .where('id', '=', 'f20000e2-0000-4000-8000-000000000003')
      .executeTakeFirstOrThrow();
    expect(row.categoryId).toBe(source.id);
  });

  it('moves both transactions to Uncategorized and removes the source', async () => {
    const source = content(
      await callTool(userId, 'finance_category_create', { name: 'Source For Uncategorized' }),
    );
    const target = content(
      await callTool(userId, 'finance_category_create', { name: 'Uncategorized' }),
    );
    const before = await db
      .selectFrom('app.financeCategories')
      .select('id')
      .where('userId', '=', userId)
      .execute();
    await seedTransactions(userId, [
      {
        id: 'f20000e2-0000-4000-8000-000000000013',
        accountId: checkingId,
        postedOn: '2026-06-13',
        description: 'Uncategorized move one',
        amount: -100,
        transactionType: 'debit',
        categoryId: source.id!,
        externalId: 'cat-uncategorized-ext-1',
      },
      {
        id: 'f20000e2-0000-4000-8000-000000000014',
        accountId: checkingId,
        postedOn: '2026-06-14',
        description: 'Uncategorized move two',
        amount: -200,
        transactionType: 'debit',
        categoryId: source.id!,
        externalId: 'cat-uncategorized-ext-2',
      },
    ]);

    const merged = content(
      await callTool(userId, 'finance_category_merge', {
        from: source.id!,
        into: target.id!,
      }),
    );
    expect(merged).toMatchObject({
      transactionsReassigned: 2,
      category: { id: target.id, name: 'Uncategorized' },
      removedCategory: { id: source.id, name: 'Source For Uncategorized' },
      reason: null,
    });
    const rows = await db
      .selectFrom('app.financeTransactions')
      .select('categoryId')
      .where('userId', '=', userId)
      .where('id', 'in', [
        'f20000e2-0000-4000-8000-000000000013',
        'f20000e2-0000-4000-8000-000000000014',
      ])
      .execute();
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.categoryId === target.id)).toBe(true);
    expect(await categoryByName(userId, 'Source For Uncategorized')).toBeUndefined();
    const after = await db
      .selectFrom('app.financeCategories')
      .select('id')
      .where('userId', '=', userId)
      .execute();
    expect(after).toHaveLength(before.length - 1);
  });

  it('may merge into Uncategorized but never out of it', async () => {
    const source = content(await callTool(userId, 'finance_category_create', { name: 'To Junk' }));
    await callTool(userId, 'finance_category_create', { name: 'Uncategorized' });

    const intoJunk = content(
      await callTool(userId, 'finance_category_merge', {
        from: 'To Junk',
        into: 'Uncategorized',
      }),
    );
    expect(intoJunk.reason).toBeNull();

    const outOfJunk = content(
      await callTool(userId, 'finance_category_merge', {
        from: 'Uncategorized',
        into: 'To Junk',
      }),
    );
    expect(outOfJunk.reason).toBe('protected_category');
    expect(source.id).toBeTruthy();
  });

  it('reports an unknown category', async () => {
    await expect(
      callTool(userId, 'finance_category_merge', {
        from: 'nope',
        into: 'Uncategorized',
        dryRun: true,
      }),
    ).rejects.toMatchObject({ details: { reason: 'unknown_category' } });
  });

  it('honours the selected stage in dry-run output', async () => {
    await callTool(userId, 'finance_category_create', { name: 'Stage Preview Source' });
    await callTool(userId, 'finance_category_create', { name: 'Stage Preview Target' });

    const preserve = content(
      await callTool(userId, 'finance_category_merge', {
        from: 'Stage Preview Source',
        into: 'Stage Preview Target',
        stage: 'preserve',
        dryRun: true,
      }),
    );
    const repoint = content(
      await callTool(userId, 'finance_category_merge', {
        from: 'Stage Preview Source',
        into: 'Stage Preview Target',
        stage: 'repoint',
        dryRun: true,
      }),
    );
    const merge = content(
      await callTool(userId, 'finance_category_merge', {
        from: 'Stage Preview Source',
        into: 'Stage Preview Target',
        stage: 'merge',
        dryRun: true,
      }),
    );

    expect(preserve.steps?.preserveTags.tags).toHaveLength(1);
    expect(preserve.steps?.repointRules.repointed).toEqual([]);
    expect(preserve.steps?.merge.transactionsReassigned).toBe(0);
    expect(repoint.steps?.preserveTags.tags).toEqual([]);
    expect(repoint.steps?.merge.transactionsReassigned).toBe(0);
    expect(merge.steps?.preserveTags.tags).toEqual([]);
    expect(merge.reason).toBe('untagged_sources');
  });
});

describe('finance_category_merge — taxonomy guarantees', () => {
  const shared = { userId, accountId: checkingId, postedOn: '2026-07-01' };

  it('merges a 3,500 transaction category and preserves currency totals', async () => {
    const source = content(
      await callTool(userId, 'finance_category_create', { name: 'Long Merge Source' }),
    );
    const target = content(
      await callTool(userId, 'finance_category_create', { name: 'Long Merge Target' }),
    );
    const rows = Array.from({ length: 3500 }, (_, index) => ({
      id: `f20000e3-3500-4000-8000-${String(index + 1).padStart(12, '0')}`,
      description: `Long merge row ${index + 1}`,
      amount: -1,
    }));
    await seedCategorizedRows({ ...shared, categoryId: source.id! }, rows);

    const startedAt = performance.now();
    const result = content(
      await callTool(userId, 'finance_category_merge', {
        from: 'Long Merge Source',
        into: 'Long Merge Target',
      }),
    );
    const durationMs = performance.now() - startedAt;
    expect(durationMs).toBeLessThan(15_000);
    expect(result.transactionsReassigned).toBe(3500);
    expect(result.currencyTotals).toEqual([{ currencyCode: 'USD', before: -3500, after: -3500 }]);
    const reassigned = await db
      .selectFrom('app.financeTransactions')
      .select((eb) => eb.fn.countAll<number>().as('count'))
      .where('userId', '=', userId)
      .where('categoryId', '=', target.id!)
      .executeTakeFirstOrThrow();
    expect(Number(reassigned.count)).toBe(3500);
  }, 30_000);

  it('gives every source transaction a tag that reproduces the source set when filtered', async () => {
    const alpha = content(await callTool(userId, 'finance_category_create', { name: 'Alpha' }));
    const beta = content(await callTool(userId, 'finance_category_create', { name: 'Beta' }));
    const bucket = content(await callTool(userId, 'finance_category_create', { name: 'Bucket' }));

    const alphaIds = [
      'f20000e3-0000-4000-8000-000000000001',
      'f20000e3-0000-4000-8000-000000000002',
    ];
    const betaIds = ['f20000e3-0000-4000-8000-000000000003'];
    await seedCategorizedRows({ ...shared, categoryId: alpha.id! }, [
      { id: alphaIds[0]!, description: 'Alpha one', amount: -12.5 },
      { id: alphaIds[1]!, description: 'Alpha two', amount: -5 },
    ]);
    await seedCategorizedRows({ ...shared, categoryId: beta.id! }, [
      { id: betaIds[0]!, description: 'Beta one', amount: -8 },
    ]);

    const result = content(
      await callTool(userId, 'finance_category_merge', {
        from: ['Alpha', 'Beta'],
        into: 'Bucket',
      }),
    );

    expect(result.reason).toBeNull();
    expect(result.transactionsReassigned).toBe(3);
    expect(result.removedCategories?.map((category) => category.name).sort()).toEqual([
      'Alpha',
      'Beta',
    ]);
    expect(result.totalsUnchanged).toBe(true);
    expect(result.currencyTotals).toEqual([{ currencyCode: 'USD', before: -25.5, after: -25.5 }]);
    expect(result.steps?.preserveTags.transactionsTagged).toBe(3);

    // Filtering the merged category by a preserved tag reproduces the source set exactly.
    for (const [tagName, expected] of [
      ['Alpha', alphaIds],
      ['Beta', betaIds],
    ] as const) {
      const search = searchContent(
        await callTool(userId, 'finance_transaction_search', {
          categoryName: 'Bucket',
          tag: tagName,
          limit: 50,
        }),
      );
      expect(search.transactions?.map((transaction) => transaction.id).sort()).toEqual(
        [...expected].sort(),
      );
    }

    const breakdown = breakdownContent(
      await callTool(userId, 'finance_category_tag_breakdown', {
        category: 'Bucket',
        from: '2026-07-01',
        to: '2026-07-31',
      }),
    );
    expect(breakdown.category).toEqual({ id: bucket.id, name: bucket.name });
    expect(
      breakdown.tags?.map((tag) => ({
        tagName: tag.tagName,
        spent: tag.spent,
        transactionCount: tag.transactionCount,
      })),
    ).toEqual([
      { tagName: 'Alpha', spent: 17.5, transactionCount: 2 },
      { tagName: 'Beta', spent: 8, transactionCount: 1 },
    ]);
    expect(breakdown.totals).toEqual([{ currencyCode: 'USD', spent: 25.5, transactionCount: 3 }]);
  });

  it('blocks on an unrepointed rule with the rule named, then merges once repointed', async () => {
    const source = content(await callTool(userId, 'finance_category_create', { name: 'Rule Src' }));
    const target = content(
      await callTool(userId, 'finance_category_create', { name: 'Rule Target' }),
    );
    await seedCategorizedRows({ ...shared, categoryId: source.id! }, [
      { id: 'f20000e3-0000-4000-8000-000000000011', description: 'Rule row', amount: -4 },
    ]);

    const created = ruleContent(
      await callTool(userId, 'finance_rule_create', {
        name: 'Rule for Src',
        category: 'Rule Src',
        matchPattern: 'rule row',
      }),
    );
    expect(created.reason).toBeNull();
    expect(created.rule?.category).toEqual({ id: source.id, name: source.name });

    // Preserve, then attempt the merge with the rule still naming the source.
    await callTool(userId, 'finance_category_merge', {
      from: 'Rule Src',
      into: 'Rule Target',
      stage: 'preserve',
    });
    await expect(
      callTool(userId, 'finance_category_merge', {
        from: 'Rule Src',
        into: 'Rule Target',
        stage: 'merge',
      }),
    ).rejects.toThrow(
      'unrepointed_rules: 1 rule(s) still reference a merged category (Rule for Src → Rule Src)',
    );

    // The block is real: the source category and its transactions are untouched.
    expect(await categoryByName(userId, 'Rule Src')).toBeDefined();
    const stillThere = await db
      .selectFrom('app.financeTransactions')
      .select('categoryId')
      .where('id', '=', 'f20000e3-0000-4000-8000-000000000011')
      .executeTakeFirstOrThrow();
    expect(stillThere.categoryId).toBe(source.id);

    const repointed = ruleContent(
      await callTool(userId, 'finance_rule_update', {
        rule: 'Rule for Src',
        category: 'Rule Target',
      }),
    );
    expect(repointed.reason).toBeNull();
    expect(repointed.rule?.category).toEqual({ id: target.id, name: target.name });

    const merged = content(
      await callTool(userId, 'finance_category_merge', {
        from: 'Rule Src',
        into: 'Rule Target',
      }),
    );
    expect(merged.reason).toBeNull();
    expect(merged.removedCategory?.name).toBe('Rule Src');

    // No rule in the system references the category that no longer exists.
    const stale = await db
      .selectFrom('app.financeRules')
      .select('name')
      .where('actionCategoryId', '=', source.id!)
      .execute();
    expect(stale).toEqual([]);
  });

  it('refuses to delete a category a rule still files into, naming the rule', async () => {
    await callTool(userId, 'finance_category_create', { name: 'Delete Guard Src' });
    await callTool(userId, 'finance_rule_create', {
      name: 'Delete guard rule',
      category: 'Delete Guard Src',
      matchPattern: 'guard',
    });

    await expect(
      callTool(userId, 'finance_category_delete', { category: 'Delete Guard Src' }),
    ).rejects.toThrow(
      'category_in_use: 0 transaction(s) and 1 rule(s) (Delete guard rule) reference this category.',
    );
    expect(await categoryByName(userId, 'Delete Guard Src')).toBeDefined();

    const removed = ruleContent(
      await callTool(userId, 'finance_rule_delete', { rule: 'Delete guard rule' }),
    );
    expect(removed.deleted).toEqual({ id: expect.any(String), name: 'Delete guard rule' });
    expect(removed.reason).toBeNull();

    // With the rule gone the category can be deleted.
    const deleted = content(
      await callTool(userId, 'finance_category_delete', { category: 'Delete Guard Src' }),
    );
    expect(deleted.deleted).toEqual(expect.objectContaining({ name: 'Delete Guard Src' }));
  });

  it('lists the rules and the category each one files into', async () => {
    const category = content(
      await callTool(userId, 'finance_category_create', { name: 'Listed Category' }),
    );
    await callTool(userId, 'finance_rule_create', {
      name: 'Listed rule',
      category: category.name!,
      matchPattern: 'listed',
    });

    const listed = ruleContent(await callTool(userId, 'finance_rules', {}));
    expect(listed.rules?.find((rule) => rule.name === 'Listed rule')).toMatchObject({
      name: 'Listed rule',
      matchPattern: 'listed',
      category: { id: category.id, name: 'Listed Category' },
    });
    expect(listed.count).toBe(listed.rules?.length);
  });
});

describe('finance_category_delete', () => {
  it('deletes an unused category addressed by id', async () => {
    const created = content(
      await callTool(userId, 'finance_category_create', { name: 'Unused To Delete' }),
    );
    const before = await db
      .selectFrom('app.financeCategories')
      .select('id')
      .where('userId', '=', userId)
      .execute();

    const result = content(
      await callTool(userId, 'finance_category_delete', {
        category: created.id!,
      }),
    );
    expect(result.deleted).toEqual({ id: created.id, name: 'Unused To Delete' });
    expect(await categoryByName(userId, 'Unused To Delete')).toBeUndefined();

    const after = await db
      .selectFrom('app.financeCategories')
      .select('id')
      .where('userId', '=', userId)
      .execute();
    expect(after).toHaveLength(before.length - 1);
  });

  it('refuses an in-use category with the exact referencing transaction count', async () => {
    const created = content(
      await callTool(userId, 'finance_category_create', { name: 'Category In Use' }),
    );
    await seedTransactions(userId, [
      {
        id: 'f20000e2-0000-4000-8000-000000000011',
        accountId: checkingId,
        postedOn: '2026-06-10',
        description: 'Referenced one',
        amount: -100,
        transactionType: 'debit',
        categoryId: created.id!,
        externalId: 'cat-delete-ext-1',
      },
      {
        id: 'f20000e2-0000-4000-8000-000000000012',
        accountId: checkingId,
        postedOn: '2026-06-11',
        description: 'Referenced two',
        amount: -200,
        transactionType: 'debit',
        categoryId: created.id!,
        externalId: 'cat-delete-ext-2',
      },
    ]);

    await expect(
      callTool(userId, 'finance_category_delete', {
        category: 'Category In Use',
      }),
    ).rejects.toThrow('category_in_use: 2 transaction(s)');
    expect(await categoryByName(userId, 'Category In Use')).toBeDefined();
  });

  it('protects Uncategorized and hides another owner category as not-found', async () => {
    await callTool(userId, 'finance_category_create', { name: 'Uncategorized' });
    await expect(
      callTool(userId, 'finance_category_delete', {
        category: 'Uncategorized',
      }),
    ).rejects.toThrow('category_protected');

    const other = content(
      await callTool(otherUserId, 'finance_category_create', { name: 'Other Owner Category' }),
    );
    await expect(
      callTool(userId, 'finance_category_delete', { category: other.id! }),
    ).rejects.toThrow('Category not found');
  });
});
