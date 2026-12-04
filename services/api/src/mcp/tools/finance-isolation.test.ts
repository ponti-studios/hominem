import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { doctrineFixture } from '../../testkit/fixtures/finance-doctrine';
import {
  borrowedIds,
  leaks,
  ownerIds,
  seedLedgers,
  snapshot,
  type Ledgers,
} from '../../testkit/fixtures/finance-isolation';
import { starlingFeed } from '../../testkit/fixtures/finance-providers';
import { callTool, getToolDefinition, listTools } from '../tool-registry';
import './finance';

type Case = {
  tool: string;
  /** What the stranger sends. Most of these name the owner's rows on purpose. */
  input: (ledgers: Ledgers) => Record<string, unknown>;
  /** A pattern is the error it should throw; an object is what the answer should look like. */
  outcome: RegExp | Record<string, unknown>;
  /** The owner sending the same thing does see their data, so a clean stranger answer means something. */
  ownerSees?: boolean;
};

const importRow = (account: string, extra: Record<string, unknown> = {}) => ({
  postedOn: '2026-11-10',
  account,
  description: 'Stranger Import',
  amountCents: -100,
  source: 'copilot-money',
  currencyCode: 'GBP',
  ...extra,
});

const cases: Case[] = [
  // Runs first, before any other case gives the stranger an account that could take the feed.
  {
    tool: 'finance_sync',
    input: ({ owner: o }) => ({
      starling: [starlingFeed({ accountUid: o.providerAccountId })],
      windows: { starling_since: '2026-01-01', plaid_since: '2026-01-01', until: '2026-11-28' },
    }),
    outcome: { added: 0, held: [{ holdoutReason: expect.stringContaining('no hominem account') }] },
  },
  { tool: 'finance_accounts', input: () => ({}), outcome: {}, ownerSees: true },
  { tool: 'finance_account_summary', input: () => ({}), outcome: {}, ownerSees: true },
  { tool: 'finance_net_worth', input: () => ({}), outcome: {}, ownerSees: true },
  { tool: 'finance_budget_list', input: () => ({}), outcome: {}, ownerSees: true },
  { tool: 'finance_categories', input: () => ({}), outcome: {}, ownerSees: true },
  { tool: 'finance_doctrine_get', input: () => ({}), outcome: {}, ownerSees: true },
  {
    tool: 'finance_doctrine_suggest',
    input: () => ({ minRows: 1 }),
    outcome: {},
    ownerSees: true,
  },
  {
    tool: 'finance_doctrine_extend',
    input: () => ({ minRows: 1, dryRun: true }),
    outcome: { dryRun: true },
  },
  {
    tool: 'finance_recategorize',
    input: () => ({ dryRun: false }),
    outcome: { updated: 0 },
  },
  { tool: 'finance_rules', input: () => ({}), outcome: {}, ownerSees: true },
  { tool: 'finance_rulings_queue', input: () => ({}), outcome: {}, ownerSees: true },
  { tool: 'finance_bill_list', input: () => ({}), outcome: {}, ownerSees: true },
  { tool: 'finance_recent_transactions', input: () => ({}), outcome: {}, ownerSees: true },
  {
    tool: 'finance_spending_by_category',
    input: () => ({ from: '2026-11-01', to: '2026-11-30' }),
    outcome: {},
    ownerSees: true,
  },
  {
    tool: 'finance_top_merchants',
    input: () => ({ from: '2026-11-01', to: '2026-11-30' }),
    outcome: {},
    ownerSees: true,
  },
  {
    tool: 'finance_tag_breakdown',
    input: () => ({ from: '2026-11-01', to: '2026-11-30' }),
    outcome: {},
    ownerSees: true,
  },
  {
    tool: 'finance_monthly_stats',
    input: () => ({ month: '2026-11' }),
    outcome: {},
    ownerSees: true,
  },
  { tool: 'finance_runway', input: () => ({}), outcome: {}, ownerSees: true },
  {
    tool: 'finance_wealth_brief',
    input: () => ({ date: '2026-11-06' }),
    outcome: {},
    ownerSees: true,
  },
  {
    tool: 'finance_wealth_look',
    input: () => ({ as_of: '2026-11-06' }),
    outcome: {},
    ownerSees: true,
  },
  {
    tool: 'finance_wealth_close',
    input: () => ({ month: '2026-11', today: '2026-11-28' }),
    outcome: {},
    ownerSees: true,
  },
  {
    tool: 'finance_wealth_integrity',
    input: () => ({ date: '2026-11-06' }),
    outcome: {},
  },
  {
    tool: 'finance_budget_breakdown',
    input: () => ({ monthlyIncomeCents: 100000 }),
    outcome: {},
  },
  {
    tool: 'finance_account_summary',
    input: ({ owner: o }) => ({ accountId: o.accountId }),
    outcome: /Account not found/,
  },
  {
    tool: 'finance_recent_transactions',
    input: ({ owner: o }) => ({ accountId: o.accountId }),
    outcome: { transactions: [] },
  },
  { tool: 'finance_transaction_search', input: () => ({}), outcome: {}, ownerSees: true },
  {
    tool: 'finance_transaction_search',
    input: ({ owner: o }) => ({ accountId: o.accountId }),
    outcome: { transactions: [], filteredCount: 0 },
  },
  {
    tool: 'finance_transaction_search',
    input: ({ owner: o }) => ({ categoryName: o.categoryName }),
    outcome: { transactions: [], filteredCount: 0 },
  },
  {
    tool: 'finance_transaction_search',
    input: ({ owner: o }) => ({ tag: o.tagName }),
    outcome: { transactions: [], filteredCount: 0 },
  },
  {
    tool: 'finance_top_merchants',
    input: ({ owner: o }) => ({ accountId: o.accountId }),
    outcome: { merchants: [] },
  },
  {
    tool: 'finance_tag_breakdown',
    input: ({ owner: o }) => ({ accountId: o.accountId }),
    outcome: { breakdown: [] },
  },
  {
    tool: 'finance_category_tag_breakdown',
    input: ({ owner: o }) => ({ category: o.categoryName }),
    outcome: /Category not found/,
  },
  {
    tool: 'finance_category_tag_breakdown',
    input: ({ owner: o }) => ({ category: o.categoryId }),
    outcome: /Category not found/,
  },
  {
    tool: 'finance_bill_get',
    input: ({ owner: o }) => ({ billId: o.billId }),
    outcome: { bill: null },
  },
  {
    tool: 'finance_budget_get',
    input: ({ owner: o }) => ({ budgetId: o.budgetId }),
    outcome: { budget: null },
  },
  {
    tool: 'finance_account_create',
    input: ({ owner: o }) => ({
      name: 'Stranger Second',
      currencyCode: 'GBP',
      providerAccountId: o.providerAccountId,
      provider: 'starling',
    }),
    outcome: { created: true },
  },
  {
    tool: 'finance_account_update',
    input: ({ owner: o }) => ({ accountId: o.accountId, name: 'Taken Over' }),
    outcome: { updated: false, reason: 'unknown_account' },
  },
  {
    tool: 'finance_account_delete',
    input: ({ owner: o }) => ({ accountId: o.accountId }),
    outcome: /Account not found/,
  },
  { tool: 'finance_primary_currency_set', input: () => ({ currencyCode: 'USD' }), outcome: {} },
  {
    tool: 'finance_bill_create',
    input: ({ owner: o }) => ({
      name: 'Stranger New Bill',
      kind: 'water',
      paymentMethod: 'manual',
      amountModel: 'fixed',
      currencyCode: 'GBP',
      accountId: o.accountId,
    }),
    outcome: /Finance account not found/,
  },
  {
    tool: 'finance_bill_update',
    input: ({ owner: o }) => ({ billId: o.billId, name: 'Taken Over' }),
    outcome: /Finance bill not found/,
  },
  {
    tool: 'finance_bill_update',
    input: ({ owner: o, stranger: s }) => ({ billId: s.billId, accountId: o.accountId }),
    outcome: /Finance bill not found/,
  },
  {
    tool: 'finance_bill_delete',
    input: ({ owner: o }) => ({ billId: o.billId }),
    outcome: /Finance bill not found/,
  },
  {
    tool: 'finance_bill_log_balance',
    input: ({ owner: o }) => ({
      billId: o.billId,
      checkedAt: '2026-11-06T09:00:00Z',
      balanceCents: 1,
      supplyStatus: 'connected',
      source: 'user_report',
    }),
    outcome: { entry: null, bill: null },
  },
  {
    tool: 'finance_budget_create',
    input: ({ owner: o }) => ({ categoryId: o.categoryId, amountCents: 1, cadence: 'monthly' }),
    outcome: /Finance category not found/,
  },
  {
    tool: 'finance_budget_create',
    input: ({ owner: o, stranger: s }) => ({
      categoryId: s.categoryId,
      tagId: o.tagId,
      amountCents: 1,
      cadence: 'monthly',
    }),
    outcome: /Tag not found/,
  },
  {
    tool: 'finance_budget_set',
    input: ({ owner: o }) => ({
      categoryId: o.categoryId,
      amountCents: 1,
      cadence: 'monthly',
      tagBudgets: [],
    }),
    outcome: /Finance category not found/,
  },
  {
    tool: 'finance_budget_set',
    input: ({ owner: o, stranger: s }) => ({
      categoryId: s.categoryId,
      amountCents: 1,
      cadence: 'monthly',
      tagBudgets: [{ tagId: o.tagId, amountCents: 1, cadence: 'monthly' }],
    }),
    outcome: /Tag not found/,
  },
  {
    tool: 'finance_budget_update',
    input: ({ owner: o }) => ({ budgetId: o.budgetId, amountCents: 1 }),
    outcome: /Budget not found/,
  },
  {
    tool: 'finance_budget_delete',
    input: ({ owner: o }) => ({ budgetId: o.budgetId }),
    outcome: /Budget not found/,
  },
  {
    tool: 'finance_category_create',
    input: ({ owner: o }) => ({ name: o.categoryName, dryRun: true }),
    outcome: {},
  },
  {
    tool: 'finance_category_delete',
    input: ({ owner: o }) => ({ category: o.categoryId }),
    outcome: /Category not found/,
  },
  {
    tool: 'finance_category_delete',
    input: ({ owner: o }) => ({ category: o.categoryName }),
    outcome: /Category not found/,
  },
  {
    tool: 'finance_category_merge',
    input: ({ owner: o, stranger: s }) => ({ from: o.categoryId, into: s.categoryId }),
    outcome: /Finance category not found/,
  },
  {
    tool: 'finance_category_merge',
    input: ({ owner: o, stranger: s }) => ({ from: s.categoryId, into: o.categoryId }),
    outcome: /Finance category not found/,
  },
  {
    tool: 'finance_category_merge',
    input: ({ owner: o, stranger: s }) => ({ from: o.categoryName, into: s.categoryName }),
    outcome: /Finance category not found/,
  },
  {
    tool: 'finance_tag_rename',
    input: ({ owner: o }) => ({ from: o.tagName, to: 'Taken Over' }),
    outcome: { tag: null, reason: 'unknown_tag' },
  },
  {
    tool: 'finance_tag_merge',
    input: ({ owner: o, stranger: s }) => ({ from: o.tagName, into: s.tagName }),
    outcome: { tag: null, reason: 'unknown_tag' },
  },
  {
    tool: 'finance_rule_create',
    input: ({ owner: o }) => ({
      name: 'Stranger Borrow',
      category: o.categoryId,
      matchPattern: 'x',
    }),
    outcome: { rule: null, reason: 'unknown_category' },
  },
  {
    tool: 'finance_rule_create',
    input: ({ owner: o }) => ({
      name: 'Stranger Borrow Name',
      category: o.categoryName,
      matchPattern: 'x',
    }),
    outcome: { rule: null, reason: 'unknown_category' },
  },
  {
    tool: 'finance_rule_update',
    input: ({ owner: o }) => ({ rule: o.ruleId, matchPattern: 'taken' }),
    outcome: { rule: null, reason: 'unknown_rule' },
  },
  {
    tool: 'finance_rule_update',
    input: ({ owner: o }) => ({ rule: o.ruleName, matchPattern: 'taken' }),
    outcome: { rule: null, reason: 'unknown_rule' },
  },
  {
    tool: 'finance_rule_update',
    input: ({ owner: o, stranger: s }) => ({ rule: s.ruleId, category: o.categoryId }),
    outcome: { rule: null, reason: 'unknown_category' },
  },
  {
    tool: 'finance_rule_delete',
    input: ({ owner: o }) => ({ rule: o.ruleId }),
    outcome: /Rule not found/,
  },
  {
    tool: 'finance_rule_delete',
    input: ({ owner: o }) => ({ rule: o.ruleName }),
    outcome: /Rule not found/,
  },
  {
    tool: 'finance_transaction_delete',
    input: ({ owner: o }) => ({ ids: [o.filedId], iUnderstand: true }),
    outcome: { deleted: [] },
  },
  {
    tool: 'finance_transaction_move',
    input: ({ owner: o, stranger: s }) => ({ ids: [o.filedId], toAccount: s.accountId }),
    outcome: { moved: [], count: 0 },
  },
  {
    tool: 'finance_transaction_move',
    input: ({ owner: o, stranger: s }) => ({ ids: [s.transactionId], toAccount: o.accountId }),
    outcome: /unknown_account/,
  },
  {
    tool: 'finance_transaction_upsert',
    input: ({ owner: o }) => importRow(o.accountId),
    outcome: { created: false, reason: 'unknown_account' },
  },
  {
    tool: 'finance_transaction_upsert',
    input: ({ owner: o, stranger: s }) => importRow(s.accountId, { counterpartId: o.filedId }),
    outcome: { created: false, reason: 'invalid_counterpart' },
  },
  {
    tool: 'finance_transaction_upsert',
    input: ({ owner: o }) =>
      importRow('Stranger Mapped', { accountMap: { 'Stranger Mapped': o.accountId } }),
    outcome: { created: false, reason: 'unknown_account' },
  },
  {
    tool: 'finance_transaction_upsert',
    input: ({ stranger: s }) =>
      importRow(s.accountId, { source: 'starling', externalId: 'zzsecret-external-filed' }),
    outcome: { created: true },
  },
  {
    tool: 'finance_transactions_import',
    input: ({ owner: o }) => ({ transactions: [importRow(o.accountId)] }),
    outcome: { upserted: 0, rejected: [{ reason: 'unknown_account' }] },
  },
  {
    tool: 'finance_transactions_import',
    input: ({ owner: o }) => ({
      transactions: [importRow('Stranger Mapped')],
      accountMap: { 'Stranger Mapped': o.accountId },
    }),
    outcome: { upserted: 0, rejected: [{ reason: 'unknown_account' }] },
  },
  {
    tool: 'finance_transactions_import',
    input: ({ owner: o, stranger: s }) => ({
      transactions: [importRow(s.accountId, { counterpartId: o.filedId })],
    }),
    outcome: { upserted: 0, rejected: [{ reason: 'invalid_counterpart' }] },
  },
  {
    tool: 'finance_transactions_import',
    input: ({ owner: o }) => ({
      transactions: [importRow(o.accountName)],
      mode: 'replace',
      iUnderstand: true,
    }),
    outcome: /nothing was wiped/,
  },
  {
    tool: 'finance_balances',
    input: ({ owner: o }) => ({
      at: '2026-11-06T09:00:00Z',
      accounts: [
        {
          account: { accountUid: o.providerAccountId, currency: 'GBP' },
          balance: {},
          savingsGoalList: [],
        },
      ],
      notes: [],
    }),
    outcome: {},
  },
  {
    tool: 'finance_seed',
    input: ({ owner: o }) => ({
      accounts: [{ accountUid: o.providerAccountId, name: 'Stranger Provider', currency: 'GBP' }],
    }),
    outcome: {},
  },
  { tool: 'finance_doctrine_import', input: () => ({ doctrine: doctrineFixture() }), outcome: {} },
  {
    tool: 'finance_rulings_import_reference_rulebook',
    input: () => ({
      fingerprint: 'zzsecret-fingerprint',
      rulebook: {
        categories: ['Stranger'],
        tags: [],
        merchantRules: [],
        categoryRules: [],
        tagRules: [],
        coffeePatterns: [],
      },
    }),
    outcome: {},
  },
];

describe('finance MCP tools keep two users apart', () => {
  let ledgers: Ledgers & { cleanup: () => Promise<void> };
  let before: Awaited<ReturnType<typeof snapshot>>;

  beforeAll(async () => {
    ledgers = await seedLedgers(
      'f3590000-0000-4000-8000-000000000001',
      'f3590000-0000-4000-8000-000000000002',
    );
    before = await snapshot(ledgers.owner.id);
  });

  afterAll(() => ledgers.cleanup());

  it('has a case for every finance tool', () => {
    const registered = listTools()
      .map((tool) => tool.name)
      .filter((name) => name.startsWith('finance_'));

    expect([...new Set(cases.map((entry) => entry.tool))].sort()).toEqual(registered.sort());
  });

  it.each(cases.map((entry, index) => ({ ...entry, index })))(
    '$tool #$index',
    async ({ tool, input, outcome, ownerSees }) => {
      const request = input(ledgers);
      // A typo in a case would be refused for the wrong reason, so the input has to be well formed.
      getToolDefinition(tool)?.inputSchema.parse(request);

      const result = await callTool(ledgers.stranger.id, tool, request).then(
        (value) => ({ ok: true as const, body: value.structuredContent }),
        (error: Error) => ({ ok: false as const, body: error.message }),
      );

      if (outcome instanceof RegExp) {
        expect(result).toMatchObject({ ok: false });
        expect(result.body).toMatch(outcome);
      } else expect(result).toMatchObject({ ok: true, body: outcome });
      expect(leaks(result.body, request, ownerIds(ledgers.owner))).toEqual([]);
      expect(await snapshot(ledgers.owner.id)).toEqual(before);
      expect(await borrowedIds(ledgers.stranger.id, ledgers.owner)).toEqual([]);

      if (ownerSees) {
        const seen = await callTool(ledgers.owner.id, tool, request);
        expect(leaks(seen.structuredContent, request, ownerIds(ledgers.owner))).not.toEqual([]);
      }
    },
  );
});
