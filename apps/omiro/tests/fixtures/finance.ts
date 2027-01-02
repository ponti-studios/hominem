import type {
  AccountListOutput,
  BudgetListOutput,
  MonthlyStatsOutput,
  TransactionListOutput,
} from '@hominem/rpc/finance';

import type { RunwayForecast, SeriesPoint } from '~/services/finance/insights-schema';

type Account = AccountListOutput['accounts'][number];

const checking: Account = {
  accountNumber: null,
  accountType: 'checking',
  allowedCurrencies: ['USD'],
  balanceCents: 1_250_000,
  currencyCode: 'USD',
  id: 'acct-1',
  includeInNetWorth: true,
  lifecycleStatus: 'open',
  name: 'Everyday',
  provider: null,
  providerAccountId: null,
};

export const accountList: AccountListOutput = {
  accounts: [
    checking,
    { ...checking, accountType: 'credit_card', balanceCents: -50_000, id: 'acct-2', name: 'Visa' },
    { ...checking, balanceCents: 30_000, currencyCode: 'GBP', id: 'acct-3', name: 'London' },
  ],
  count: 3,
  totalCount: 3,
};

export const transactionList: TransactionListOutput = {
  data: [
    {
      accountId: 'acct-1',
      accountName: 'Everyday',
      amount: -82.4,
      categoryId: 'cat-1',
      categoryName: 'Groceries',
      counterpartId: null,
      currencyCode: 'USD',
      description: 'GREEN GROCER 0042',
      excluded: false,
      id: 'tx-1',
      merchantName: 'Green Grocer',
      notes: null,
      pending: false,
      postedOn: '2026-12-30',
      recurring: false,
      source: null,
      tags: [],
      transactionType: 'debit',
      userId: 'user-1',
    },
  ],
  filteredCount: 1,
  nextCursor: null,
  totalUserCount: 1,
};

export const seriesPoint = (date: string, expenses: number, income = 0): SeriesPoint => ({
  amount: income - expenses,
  average: expenses,
  count: 2,
  date,
  expenses,
  income,
});

export const monthlyStats: Pick<MonthlyStatsOutput, 'currencyBreakdown'> = {
  currencyBreakdown: [
    {
      averageTransaction: 20,
      currencyCode: 'GBP',
      expenses: 40,
      income: 0,
      net: -40,
      tagSpending: [],
      topMerchant: 'Tube',
      topTag: 'Transit',
      transactionCount: 2,
    },
    {
      averageTransaction: 150,
      currencyCode: 'USD',
      expenses: 800,
      income: 3200,
      net: 2400,
      tagSpending: [
        { amount: 200, name: 'Travel' },
        { amount: 600, name: 'Food' },
      ],
      topMerchant: 'Green Grocer',
      topTag: 'Food',
      transactionCount: 9,
    },
  ],
};

type Budget = Extract<BudgetListOutput['budgets'][number], { spentCents: number }>;

const groceries: Budget = {
  amountCents: 25_000,
  availableCents: 25_000,
  breach: null,
  cadence: 'monthly',
  categoryId: 'cat-1',
  categoryName: 'Groceries',
  createdAt: '2026-01-01T00:00:00.000Z',
  currencyCode: 'USD',
  id: 'budget-1',
  openingBalanceCents: 0,
  pace: {
    paceStatus: 'on_track',
    periodElapsedFraction: 0.5,
    projectedExhaustionDate: null,
    projectedSpendCents: 20_000,
    spentFraction: 0.4,
  },
  period: { endsOn: '2026-12-31', startsOn: '2026-12-01' },
  remainingCents: 15_000,
  spentCents: 10_000,
  sweptToSavingsCents: 0,
  tagBudgets: [],
  tagId: null,
  tagName: null,
  uncountedForeignTransactionCount: 0,
  uncountedForeignTransactions: [],
  updatedAt: '2026-01-01T00:00:00.000Z',
};

export const budgetList: BudgetListOutput = {
  breaches: [],
  budgets: [
    groceries,
    {
      ...groceries,
      cadence: 'weekly',
      categoryName: 'Dining out',
      id: 'budget-2',
      remainingCents: -2_500,
      spentCents: 27_500,
      uncountedForeignTransactionCount: 3,
    },
    { ...groceries, id: 'budget-3', tagId: 'tag-1', tagName: 'Snacks' },
  ],
  count: 3,
  primaryCurrency: 'USD',
  storedBudgets: [],
  warning: null,
};

/** $18,000 against $1,500 a month: a year. */
export const runwayForecast: RunwayForecast = {
  runway: {
    asOfDate: '2026-12-09',
    currencyCode: 'USD',
    startingCash: 18_000,
    weeklyRecurringOutflow: 1200 / (365.25 / 12 / 7),
    weeklyVariableAllowance: 300 / (365.25 / 12 / 7),
  },
  settings: {
    budgets: [
      { amount: 300, category: 'Groceries', categoryId: 'cat-1', currencyCode: 'USD', id: 'cap-1' },
      { amount: 90, category: 'Groceries', categoryId: 'cat-1', currencyCode: 'GBP', id: 'cap-2' },
    ],
    categories: [
      { id: 'cat-1', name: 'Groceries' },
      { id: 'cat-2', name: 'Travel' },
    ],
    currencies: ['GBP', 'USD'],
    currencyCode: 'USD',
  },
};

export const affordabilityContext = {
  asOfDate: '2026-12-09',
  availableCurrencies: ['GBP', 'USD'],
  currencyCode: 'USD',
  monthlyExpenses: 1000,
  monthlyIncome: 6700,
  startingCash: 22_061,
};
