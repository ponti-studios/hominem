import type {
  AccountListOutput,
  AffordabilityContextOutput,
  MonthlyStatsOutput,
  SpendingTimeSeriesOutput,
  TagBreakdownOutput,
  TopMerchantsOutput,
  TransactionListOutput,
} from '@hominem/rpc/finance';
import { z } from 'zod';

const nullableText = z.string().nullable();
const nullableNumber = z.number().nullable();

export const accountListSchema = z.object({
  accounts: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      accountType: z.string(),
      currencyCode: z.string(),
      allowedCurrencies: z.array(z.string()),
      lifecycleStatus: z.string(),
      includeInNetWorth: z.boolean(),
      balanceCents: z.number(),
      provider: nullableText,
      providerAccountId: nullableText,
      accountNumber: nullableText,
    }),
  ),
  count: z.number(),
  totalCount: z.number(),
}) satisfies z.ZodType<AccountListOutput>;

export const transactionListSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      userId: z.string(),
      accountId: z.string(),
      amount: z.number(),
      description: nullableText,
      postedOn: z.string(),
      merchantName: nullableText,
      currencyCode: z.string(),
      accountName: z.string(),
      transactionType: z.string(),
      categoryId: nullableText,
      categoryName: nullableText,
      tags: z.array(z.string()),
      notes: nullableText,
      counterpartId: nullableText,
      recurring: z.boolean(),
      pending: z.boolean(),
      excluded: z.boolean(),
      source: nullableText,
    }),
  ),
  filteredCount: z.number(),
  totalUserCount: z.number(),
  nextCursor: nullableText,
}) satisfies z.ZodType<TransactionListOutput>;

const seriesPointSchema = z.object({
  date: z.string(),
  amount: z.number(),
  expenses: z.number(),
  income: z.number(),
  count: z.number(),
  average: z.number(),
});

export const spendingSeriesSchema = z.object({
  currencyCodes: z.array(z.string()),
  data: z.array(seriesPointSchema),
}) satisfies z.ZodType<SpendingTimeSeriesOutput>;

export type SeriesPoint = z.infer<typeof seriesPointSchema>;

export const tagBreakdownSchema = z.object({
  breakdown: z.array(
    z.object({
      tag: z.string(),
      amount: z.number(),
      percentage: z.number(),
      transactionCount: z.number(),
      currencyCode: z.string(),
    }),
  ),
  totalSpending: nullableNumber,
  totalsByCurrency: z.array(
    z.object({ currencyCode: z.string(), totalSpending: z.number(), averagePerDay: z.number() }),
  ),
  averagePerDay: nullableNumber,
  currencyCode: nullableText,
  warnings: z.array(z.string()),
}) satisfies z.ZodType<TagBreakdownOutput>;

export const topMerchantsSchema = z.object({
  merchants: z.array(
    z.object({
      name: z.string(),
      totalSpent: z.number(),
      transactionCount: z.number(),
      currencyCode: z.string(),
    }),
  ),
  currencyCode: nullableText,
  warnings: z.array(z.string()),
}) satisfies z.ZodType<TopMerchantsOutput>;

/** The per-currency figures only: the API's own totals are null once a month mixes currencies. */
export const monthlyStatsSchema = z.object({
  currencyBreakdown: z.array(
    z.object({
      currencyCode: z.string(),
      income: z.number(),
      expenses: z.number(),
      net: z.number(),
      transactionCount: z.number(),
      averageTransaction: z.number(),
      topTag: z.string(),
      topMerchant: z.string(),
      tagSpending: z.array(z.object({ name: z.string(), amount: z.number() })),
    }),
  ),
}) satisfies z.ZodType<Pick<MonthlyStatsOutput, 'currencyBreakdown'>>;

const cadenceSchema = z.enum(['weekly', 'monthly', 'quarterly', 'annual']);

/** Budgets with spending worked out. Without a primary currency the API sends bare limits. */
export const budgetListSchema = z.object({
  primaryCurrency: nullableText,
  budgets: z.array(
    z.object({
      id: z.string(),
      categoryName: z.string(),
      tagId: nullableText,
      cadence: cadenceSchema,
      availableCents: z.number().optional(),
      spentCents: z.number().optional(),
      remainingCents: z.number().optional(),
      uncountedForeignTransactionCount: z.number().optional(),
    }),
  ),
});

export type BudgetList = z.infer<typeof budgetListSchema>;

export const runwayForecastSchema = z.object({
  settings: z.object({
    currencyCode: nullableText,
    currencies: z.array(z.string()),
    categories: z.array(z.object({ id: z.string(), name: z.string() })),
    budgets: z.array(
      z.object({
        id: z.string(),
        categoryId: z.string(),
        category: z.string(),
        currencyCode: z.string(),
        amount: z.number(),
      }),
    ),
  }),
  runway: z.object({
    asOfDate: z.string(),
    currencyCode: nullableText,
    startingCash: z.number(),
    weeklyRecurringOutflow: z.number(),
    weeklyVariableAllowance: z.number(),
  }),
});

export type RunwayForecast = z.infer<typeof runwayForecastSchema>;
export type MonthlyCap = RunwayForecast['settings']['budgets'][number];

export const affordabilityContextSchema = z.object({
  asOfDate: z.string(),
  currencyCode: nullableText,
  availableCurrencies: z.array(z.string()),
  startingCash: nullableNumber,
  monthlyIncome: nullableNumber,
  monthlyExpenses: nullableNumber,
}) satisfies z.ZodType<
  Pick<
    AffordabilityContextOutput,
    | 'asOfDate'
    | 'currencyCode'
    | 'availableCurrencies'
    | 'startingCash'
    | 'monthlyIncome'
    | 'monthlyExpenses'
  >
>;

export type AffordabilityContext = z.infer<typeof affordabilityContextSchema>;

export const financeTagsSchema = z.array(
  z.object({ id: z.string(), userId: z.string(), name: z.string(), color: nullableText }),
);
