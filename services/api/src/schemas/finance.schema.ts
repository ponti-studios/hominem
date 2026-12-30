import { z } from 'zod';

export const financeMonthlySummaryQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  limit: z.coerce.number().int().min(1).max(50).default(25),
});

export const financeMonthlySummarySchema = z.object({
  month: z.string(),
  startsOn: z.string(),
  endsBefore: z.string(),
  currencyCode: z.string().nullable(),
  totalSpent: z.number(),
  totalIncome: z.number(),
  transactionCount: z.number().int().nonnegative(),
  topMerchants: z.array(
    z.object({
      merchantName: z.string(),
      totalSpent: z.number(),
      transactionCount: z.number().int().nonnegative(),
    }),
  ),
  transactions: z.array(
    z.object({
      transactionId: z.string().uuid(),
      accountId: z.string().uuid(),
      accountName: z.string(),
      institutionName: z.string().nullable(),
      postedOn: z.string(),
      amount: z.number(),
      transactionType: z.string(),
      merchantName: z.string().nullable(),
    }),
  ),
});

// ── MCP tools ────────────────────────────────────────────────────────

const isoDateSchema = z.iso.date().describe('ISO calendar date in YYYY-MM-DD format.');
const financeAccountIdSchema = z.string().uuid();

const mcpLimitSchema = z.number().int().min(1).max(50);

// -- finance_net_worth --

const financeAccountBalanceSchema = z.object({
  accountId: z.string(),
  name: z.string(),
  institution: z.string().nullable(),
  accountType: z.string(),
  currencyCode: z.string(),
  balance: z.number(),
  balanceAsOf: z.string().nullable(),
});

export const financeNetWorthInputSchema = z.strictObject({
  includeClosed: z
    .boolean()
    .default(false)
    .describe('Whether to include closed accounts in the current balance totals.'),
});

export const financeNetWorthOutputSchema = z.object({
  asOf: z.string(),
  totals: z.array(
    z.object({
      currencyCode: z.string(),
      total: z.number(),
      accountCount: z.number().int().min(0),
    }),
  ),
  accounts: z.array(financeAccountBalanceSchema),
  warnings: z.array(z.string()),
});

// -- finance_recent_transactions --

const financeTransactionSchema = z.object({
  id: z.string(),
  accountId: z.string(),
  accountName: z.string(),
  postedOn: z.string(),
  description: z.string().nullable(),
  merchantName: z.string().nullable(),
  amount: z.number(),
  currencyCode: z.string(),
  transactionType: z.string(),
  categoryId: z.string().nullable(),
  categoryName: z.string().nullable(),
  tags: z.array(z.string()),
  notes: z.string().nullable(),
  externalId: z.string().nullable().optional(),
  orderNumber: z.string().nullable().describe('Order number stored independently from notes.'),
  source: z.string().nullable(),
  recurring: z.boolean(),
  pending: z.boolean(),
  excluded: z.boolean(),
  counterpartId: z
    .string()
    .nullable()
    .describe('Other leg of an internal transfer; mirrored on both rows.'),
});

export const financeRecentTransactionsInputSchema = z
  .strictObject({
    accountId: financeAccountIdSchema
      .optional()
      .describe(
        'Optional. Omit to include every account; set only to narrow to one account UUID returned by a finance tool.',
      ),
    from: isoDateSchema
      .optional()
      .describe('Inclusive ISO calendar date (YYYY-MM-DD) in the user timezone.'),
    to: isoDateSchema
      .optional()
      .describe('Inclusive ISO calendar date (YYYY-MM-DD) in the user timezone.'),
    limit: mcpLimitSchema
      .default(20)
      .describe('Maximum number of transactions to return, from 1 to 50.'),
  })
  .superRefine((value, context) => {
    if (value.from && value.to && value.from > value.to) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'from must be on or before to.',
        path: ['to'],
      });
    }
  });

export const financeRecentTransactionsOutputSchema = z.object({
  transactions: z.array(financeTransactionSchema),
  count: z.number().int().min(0),
});

// -- finance_spending_by_category --

export const financeSpendingByCategoryInputSchema = z
  .strictObject({
    from: isoDateSchema
      .optional()
      .describe('Inclusive ISO calendar date (YYYY-MM-DD) in the user timezone.'),
    to: isoDateSchema
      .optional()
      .describe('Inclusive ISO calendar date (YYYY-MM-DD) in the user timezone.'),
    limit: mcpLimitSchema
      .default(20)
      .describe('Maximum number of categories to return, from 1 to 50.'),
    category: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'One category name, case-insensitive. Returns that category with the transactions behind its total.',
      ),
  })
  .superRefine((value, context) => {
    if (value.from && value.to && value.from > value.to) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'from must be on or before to.',
        path: ['to'],
      });
    }
  });

export const financeSpendingByCategoryOutputSchema = z.object({
  from: z.string(),
  to: z.string(),
  currencyCode: z.string().nullable(),
  total: z
    .number()
    .nullable()
    .describe(
      'All matching spending, including categories past the limit. Null across currencies.',
    ),
  truncated: z.boolean(),
  categories: z.array(
    z.object({
      categoryId: z.string(),
      categoryName: z.string(),
      currencyCode: z.string(),
      spent: z.number(),
      transactionCount: z.number().int(),
    }),
  ),
  /** Newest first, and only when `category` was asked for. */
  transactions: z.array(
    z.object({
      id: z.string(),
      postedOn: z.string(),
      name: z.string(),
      currencyCode: z.string(),
      spent: z.number(),
    }),
  ),
  warnings: z.array(z.string()),
});

// -- shared filters for the report tools --

const dateRangeFields = {
  from: isoDateSchema
    .optional()
    .describe('Inclusive ISO calendar date (YYYY-MM-DD) in the user timezone.'),
  to: isoDateSchema
    .optional()
    .describe('Inclusive ISO calendar date (YYYY-MM-DD) in the user timezone.'),
};

function rejectInvertedRange(
  value: { from?: string | undefined; to?: string | undefined },
  context: z.RefinementCtx,
) {
  if (value.from && value.to && value.from > value.to) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'from must be on or before to.',
      path: ['to'],
    });
  }
}

const accountIdField = financeAccountIdSchema
  .optional()
  .describe('Stable account UUID returned by finance_accounts.');

const tagField = z
  .string()
  .min(1)
  .optional()
  .describe('Restrict to transactions carrying this tag, given as a tag id or a tag name.');

// -- finance_accounts --

export const financeAccountsInputSchema = z.strictObject({
  includeClosed: z.boolean().default(false).describe('Whether to include closed accounts.'),
  includeArchived: z
    .boolean()
    .default(false)
    .describe('Whether to include archived (hidden) accounts.'),
});

export const financeAccountsOutputSchema = z.object({
  accounts: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      accountType: z.string(),
      currencyCode: z.string(),
      allowedCurrencies: z.array(z.string()),
      lifecycleStatus: z.string(),
      includeInNetWorth: z.boolean(),
      balanceCents: z.number().int(),
      provider: z.string().nullable(),
      providerAccountId: z.string().nullable(),
      accountNumber: z.string().nullable(),
    }),
  ),
  count: z.number().int().min(0),
  totalCount: z
    .number()
    .int()
    .min(0)
    .describe('Total visible accounts before the 50-account result cap.'),
});

export const financeMcpAccountsOutputSchema = z.object({
  accounts: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      accountType: z.string(),
      currencyCode: z.string(),
      allowedCurrencies: z.array(z.string()),
      lifecycleStatus: z.string(),
      includeInNetWorth: z.boolean(),
      balance: z.number(),
      provider: z.string().nullable(),
      providerAccountId: z.string().nullable(),
      accountNumber: z.string().nullable(),
    }),
  ),
  count: z.number().int().min(0),
  totalCount: z.number().int().min(0),
});

// -- finance_account_create --

const accountTypeSchema = z.enum([
  'cash',
  'checking',
  'credit_card',
  'investment',
  'loan',
  'other',
  'retirement',
  'savings',
]);

const accountCurrencySchema = z
  .string()
  .regex(/^[A-Za-z]{3}$/, 'invalid_currency')
  .refine((code) => {
    try {
      return (
        code.toUpperCase() === 'XXX' ||
        Intl.supportedValuesOf('currency').includes(code.toUpperCase())
      );
    } catch {
      return false;
    }
  }, 'invalid_currency');

export const financeAccountCreateInputSchema = z.object({
  name: z.string().trim().min(1, 'invalid_name').describe('Display name of the account.'),
  currencyCode: accountCurrencySchema.describe('ISO 4217 currency code, e.g. USD or GBP.'),
  allowedCurrencies: z
    .array(accountCurrencySchema)
    .max(500)
    .optional()
    .describe('Currencies this account can hold; currencyCode is always allowed.'),
  institution: z.string().optional().describe('Institution name, e.g. Acme Bank.'),
  accountNumber: z.string().optional().describe('Mask / last digits as displayed elsewhere.'),
  provider: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      'Sync provider slug, e.g. starling or plaid; with providerAccountId it is the identity external syncs route by.',
    ),
  providerAccountId: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      'Bank-side account id (Starling account/saver UIDs); routing matches this before the name.',
    ),
  status: z.enum(['open', 'closed']).default('open').describe('Account lifecycle status.'),
  accountType: accountTypeSchema
    .default('checking')
    .describe(
      'Account type; cash/checking/savings count as liquid in finance_runway, so pick it deliberately.',
    ),
  includeInNetWorth: z
    .boolean()
    .default(true)
    .describe('Whether the account counts toward finance_net_worth totals. Defaults to true.'),
  dryRun: z.boolean().default(false).describe('Report the outcome without writing.'),
});

export const financeAccountCreateOutputSchema = z.object({
  id: z.string().nullable().describe('Account id; null on a dry run that would create.'),
  name: z.string(),
  currencyCode: z.string(),
  allowedCurrencies: z.array(z.string()).max(500),
  status: z.string(),
  includeInNetWorth: z.boolean().describe('Stored flag, not the requested one.'),
  provider: z.string().nullable().describe('Stored sync provider slug, normalized to lowercase.'),
  providerAccountId: z
    .string()
    .nullable()
    .describe('Stored bank-side account id; null when no identity routing is set.'),
  created: z.boolean(),
  dryRun: z.boolean(),
});

// -- finance_account_summary --

export const financeAccountSummaryInputSchema = z.strictObject({
  accountId: z
    .string()
    .uuid()
    .optional()
    .describe('Restrict to a single account; omit to summarize every account.'),
  includeClosed: z
    .boolean()
    .default(true)
    .describe('Include closed accounts (default true — reconciliation must see everything).'),
});

export const financeAccountSummaryOutputSchema = z.object({
  accounts: z.array(
    z.object({
      accountId: z.string(),
      accountName: z.string(),
      allowedCurrencies: z.array(z.string()),
      status: z.string(),
      transactionCount: z.number().int().min(0),
      excludedCount: z.number().int().min(0),
      totals: z.array(z.object({ currencyCode: z.string(), sum: z.number() })),
      minPostedOn: z.string().nullable(),
      maxPostedOn: z.string().nullable(),
    }),
  ),
  count: z.number().int().min(0),
  totalCount: z
    .number()
    .int()
    .min(0)
    .describe('Total accounts before the result cap, so truncation is visible.'),
});

export const financeAccountDeleteInputSchema = z.object({
  accountId: z.string().uuid().describe('Stable account id returned by a Finance tool.'),
});

export const financeAccountDeleteOutputSchema = z.object({
  deleted: z.object({ id: z.string(), name: z.string() }),
});

// -- finance_top_merchants --

const financeTopMerchantsFieldsSchema = z.strictObject({
  ...dateRangeFields,
  accountId: accountIdField,
  tag: tagField,
  limit: mcpLimitSchema.default(10).describe('Maximum merchants to return, from 1 to 50.'),
});

export const financeTopMerchantsInputSchema =
  financeTopMerchantsFieldsSchema.superRefine(rejectInvertedRange);

export const financeTopMerchantsOutputSchema = z.object({
  merchants: z.array(
    z.object({
      name: z.string(),
      totalSpent: z.number(),
      transactionCount: z.number().int().min(0),
      currencyCode: z.string(),
    }),
  ),
  count: z.number().int().min(0),
  currencyCode: z
    .string()
    .nullable()
    .describe('Null when spending spans multiple currencies; see warnings.'),
  warnings: z.array(z.string()),
});

// -- finance_tag_breakdown --

const financeTagBreakdownFieldsSchema = z.strictObject({
  ...dateRangeFields,
  accountId: accountIdField,
  tag: tagField,
  limit: mcpLimitSchema.default(5).describe('Maximum tags to return, from 1 to 50.'),
});

export const financeTagBreakdownInputSchema =
  financeTagBreakdownFieldsSchema.superRefine(rejectInvertedRange);

export const financeTagBreakdownOutputSchema = z.object({
  breakdown: z.array(
    z.object({
      tag: z.string(),
      amount: z.number(),
      percentage: z.number(),
      transactionCount: z.number().int().min(0),
      currencyCode: z.string(),
    }),
  ),
  totalSpending: z.number().nullable(),
  totalsByCurrency: z.array(
    z.object({
      currencyCode: z.string(),
      totalSpending: z.number(),
      averagePerDay: z.number(),
    }),
  ),
  averagePerDay: z.number().nullable(),
  currencyCode: z
    .string()
    .nullable()
    .describe('Null when spending spans multiple currencies; see warnings.'),
  warnings: z.array(z.string()),
});

// -- shared REST query variants --
//
// The REST tag-breakdown and top-merchants routes take these same filters as query-string
// params: `account` (not `accountId`) and a stringly-typed `limit`. Normalize those into the
// MCP tools' shape and validate with the same schema objects, so the two adapters can't drift
// apart on what counts as a valid date or account id. `limit` is the one field REST and MCP
// genuinely need to differ on: MCP caps it at 50 to protect an LLM's context budget, but REST
// pages (e.g. the finance app's tag-breakdown view) reasonably ask for up to 100 rows to render
// a full table — so REST gets its own, higher-ceiling limit schema instead of `mcpLimitSchema`.

const REST_ACCOUNT_UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const REST_LIMIT_MAX = 100;

function normalizeReportQuery(raw: unknown): Record<string, unknown> {
  const query = z.record(z.string(), z.unknown()).catch({}).parse(raw);
  const account = typeof query.account === 'string' ? query.account : undefined;
  return {
    ...(typeof query.from === 'string' ? { from: query.from } : {}),
    ...(typeof query.to === 'string' ? { to: query.to } : {}),
    // Web clients may send a non-UUID sentinel (e.g. "all") for the account filter.
    ...(account && REST_ACCOUNT_UUID.test(account) ? { accountId: account } : {}),
    ...(typeof query.tag === 'string' ? { tag: query.tag } : {}),
    ...(typeof query.currency === 'string' ? { currency: query.currency } : {}),
    ...(typeof query.limit === 'string' ? { limit: Number(query.limit) } : {}),
  };
}

const restLimitSchema = z.number().int().min(1).max(REST_LIMIT_MAX);
const restCurrencySchema = z
  .string()
  .regex(/^[A-Z]{3}$/)
  .optional();

export const financeTopMerchantsQuerySchema = z.preprocess(
  normalizeReportQuery,
  financeTopMerchantsFieldsSchema
    .extend({ limit: restLimitSchema.default(10), currency: restCurrencySchema })
    .superRefine(rejectInvertedRange),
);

export const financeTagBreakdownQuerySchema = z.preprocess(
  normalizeReportQuery,
  financeTagBreakdownFieldsSchema
    .extend({ limit: restLimitSchema.default(5), currency: restCurrencySchema })
    .superRefine(rejectInvertedRange),
);

// -- finance_monthly_stats --

export const financeMonthlyStatsInputSchema = z.strictObject({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected a month as YYYY-MM.')
    .optional()
    .describe('Month as YYYY-MM. Defaults to the current month.'),
});

export const financeMonthlyStatsOutputSchema = z.object({
  month: z.string(),
  income: z.number().nullable(),
  expenses: z.number().nullable(),
  net: z.number().nullable(),
  transactionCount: z.number().int().min(0),
  averageTransaction: z.number().nullable(),
  topTag: z.string().nullable(),
  topMerchant: z.string().nullable(),
  tagSpending: z.array(
    z.object({ name: z.string(), amount: z.number(), currencyCode: z.string() }),
  ),
  currencyBreakdown: z.array(
    z.object({
      currencyCode: z.string(),
      income: z.number(),
      expenses: z.number(),
      net: z.number(),
      transactionCount: z.number().int().min(0),
      averageTransaction: z.number(),
      topTag: z.string(),
      topMerchant: z.string(),
      tagSpending: z.array(z.object({ name: z.string(), amount: z.number() })),
    }),
  ),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  currencyCode: z
    .string()
    .nullable()
    .describe('Null when activity spans multiple currencies; see currencyBreakdown.'),
  warnings: z.array(z.string()),
});

// -- finance_transaction_search --

export const financeTransactionSearchInputSchema = z
  .strictObject({
    query: z
      .string()
      .min(1)
      .optional()
      .describe(
        'Case-insensitive, fuzzy text matched against transaction descriptions, merchant names, category names and account names.',
      ),
    ...dateRangeFields,
    accountId: accountIdField,
    tag: tagField,
    categoryName: z
      .string()
      .min(1)
      .optional()
      .describe('Exact category name, matched case-insensitively.'),
    transactionType: z
      .enum(['adjustment', 'debit', 'credit', 'transfer'])
      .optional()
      .describe('Restrict results to this transaction type.'),
    limit: mcpLimitSchema.default(20).describe('Maximum transactions to return, from 1 to 50.'),
    offset: z.number().int().min(0).default(0).describe('Number of matches to skip, for paging.'),
  })
  .superRefine(rejectInvertedRange);

export const financeTransactionSearchOutputSchema = z.object({
  transactions: z.array(financeTransactionSchema),
  count: z.number().int().min(0),
  filteredCount: z.number().int().min(0).describe('Matches after filters, before paging.'),
  totalUserCount: z.number().int().min(0),
});

// -- finance_runway --

export const financeRunwayInputSchema = z.strictObject({
  monthlyBudgets: z
    .array(
      z.strictObject({
        category: z.string().min(1),
        amountCents: z.number().int().min(0),
        note: z.string().optional(),
      }),
    )
    .default([])
    .describe(
      'Optional monthly spending caps per category, in cents, used as the flat variable allowance.',
    ),
  projectionWeeks: z
    .number()
    .int()
    .min(1)
    .max(52)
    .default(16)
    .describe('Number of weeks to project, from 1 to 52.'),
  asOf: isoDateSchema.optional().describe('Projection start date. Defaults to today.'),
});

export const financeRunwayOutputSchema = z.object({
  asOfDate: z.string(),
  liquidAccounts: z.array(z.object({ accountName: z.string(), balance: z.number() })),
  currencyCode: z
    .string()
    .nullable()
    .describe(
      'Currency of startingCash and the weekly projection. When liquid accounts span ' +
        'multiple currencies, the user-selected forecast currency is included; see warnings.',
    ),
  warnings: z.array(z.string()),
  startingCash: z.number(),
  weeklyRecurringOutflow: z.number(),
  recurringLookbackMonths: z.number(),
  recurringTxnCount: z.number().int().min(0),
  weeklyVariableAllowance: z.number(),
  weeks: z.array(
    z.object({
      week: z.number().int(),
      weekStart: z.string(),
      weekEnd: z.string(),
      beginningCash: z.number(),
      recurringOutflows: z.number(),
      variableAllowance: z.number(),
      netChange: z.number(),
      endingCash: z.number(),
    }),
  ),
});

// -- finance_budget_breakdown --

export const financeBudgetBreakdownInputSchema = z.strictObject({
  monthlyIncomeCents: z.number().int().min(0).describe('Monthly take-home income, in cents.'),
  savingsTargetCents: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Desired monthly savings in cents. Capped at 20% of income.'),
});

export const financeBudgetBreakdownOutputSchema = z.object({
  needs: z.number(),
  wants: z.number(),
  savings: z.number(),
  unallocated: z.number(),
});

// -- finance_budget_* (stored budgets, one per category, each with its own cadence) --

const financeBudgetCadenceSchema = z.enum(['weekly', 'monthly', 'quarterly', 'annual']);
const budgetCategoryIdSchema = z.union([
  z.string().uuid(),
  z.string().regex(/^preview-category:[A-Za-z0-9_-]+:[a-f0-9]{16}$/),
]);

const primaryCurrencySchema = accountCurrencySchema
  .refine((code) => code.toUpperCase() !== 'XXX', 'invalid_currency')
  .describe('ISO 4217 currency code, e.g. GBP. Every budget is denominated in this currency.');

const financeBudgetStatusSchema = z.object({
  id: z.string(),
  categoryId: z.string(),
  categoryName: z.string(),
  tagId: z
    .string()
    .nullable()
    .describe('Null on a category budget; set on a tag budget nested inside that category.'),
  tagName: z.string().nullable().describe('The tag’s name on a tag budget, else null.'),
  amountCents: z
    .number()
    .int()
    .describe('The limit for one period, in the primary currency cents.'),
  cadence: financeBudgetCadenceSchema,
  currencyCode: z
    .string()
    .describe('Resolved from the user profile at read time; budgets store no currency.'),
  period: z.object({
    startsOn: z.string().describe('Inclusive ISO date (YYYY-MM-DD) of the current period.'),
    endsOn: z.string().describe('Inclusive ISO date (YYYY-MM-DD) of the current period.'),
  }),
  openingBalanceCents: z
    .number()
    .int()
    .describe(
      'Carried deficit (negative) or, for annual budgets only, carried underspend. Always 0 on a tag budget.',
    ),
  availableCents: z.number().int().describe('amountCents + openingBalanceCents.'),
  spentCents: z.number().int().describe('Computed from transactions in the current period.'),
  remainingCents: z.number().int().describe('availableCents - spentCents; negative = overspent.'),
  sweptToSavingsCents: z
    .number()
    .int()
    .min(0)
    .describe(
      'Underspend of the last closed period swept to savings; always 0 for annual and tag budgets.',
    ),
  pace: z.object({
    periodElapsedFraction: z.number().describe('Fraction of the current period elapsed, 0–1.'),
    spentFraction: z
      .number()
      .nullable()
      .describe('spent / available; null when the available amount is not positive.'),
    projectedSpendCents: z
      .number()
      .int()
      .nullable()
      .describe('Current-rate projection of spend to period end; null before the period starts.'),
    projectedExhaustionDate: z
      .string()
      .nullable()
      .describe('ISO date the current rate reaches the limit, null if it never does.'),
    paceStatus: z
      .enum(['insufficient_data', 'on_track', 'ahead'])
      .describe('insufficient_data until 20% of the period has elapsed.'),
  }),
  breach: z
    .object({
      categoryId: z.string(),
      categoryName: z.string(),
      overByCents: z.number().int().positive(),
    })
    .nullable()
    .describe(
      'Set only when this category budget is over it. The category budget is the only breach line: a tag budget never sets this, even when the tag is over its own amount.',
    ),
  tagBudgets: z
    .array(
      z.object({
        budgetId: z.string().describe('Budget row id for finance_budget_get, update, or delete.'),
        tagId: z.string(),
        tagName: z.string(),
        amountCents: z.number().int(),
        cadence: financeBudgetCadenceSchema,
        amountInCategoryCadenceCents: z
          .number()
          .int()
          .describe('The tag amount converted to the category budget’s cadence.'),
        spentCents: z
          .number()
          .int()
          .describe('Spent on that tag in the tag budget’s own current period.'),
        remainingCents: z.number().int(),
        overTagBudget: z
          .boolean()
          .describe(
            'True when the tag is over its own amount. Composition information only, never a breach.',
          ),
      }),
    )
    .describe(
      'The category’s tag budgets as composition. Always empty on a tag budget. A tag over its budget is not an exception.',
    ),
  uncountedForeignTransactionCount: z
    .number()
    .int()
    .min(0)
    .describe(
      'Foreign-currency transactions with no settled primary-currency amount; they are not counted.',
    ),
  uncountedForeignTransactions: z
    .array(
      z.object({
        id: z.string(),
        postedOn: z.string(),
        currencyCode: z.string(),
        amountCents: z.number().int(),
        merchantName: z.string().nullable(),
        description: z.string().nullable(),
      }),
    )
    .describe('Up to 25 of them for context; uncountedForeignTransactionCount is authoritative.'),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const financeBudgetListInputSchema = z.strictObject({});

const financeBudgetStoredSchema = z.object({
  id: z.string(),
  categoryId: z.string(),
  categoryName: z.string(),
  tagId: z.string().nullable(),
  tagName: z.string().nullable(),
  amountCents: z.number().int(),
  cadence: financeBudgetCadenceSchema,
});

export const financeBudgetListOutputSchema = z.object({
  primaryCurrency: z.string().nullable(),
  budgets: z.array(z.union([financeBudgetStatusSchema, financeBudgetStoredSchema])),
  breaches: z
    .array(
      z.object({
        categoryId: z.string(),
        categoryName: z.string(),
        overByCents: z.number().int().positive(),
      }),
    )
    .describe(
      'Category budgets that are over their limit — the only breaches there are. A tag over its own budget never appears here.',
    ),
  count: z.number().int().min(0),
  warning: z.string().nullable(),
  storedBudgets: z.array(financeBudgetStoredSchema),
});

export const financeBudgetGetInputSchema = z.strictObject({
  budgetId: z.string().uuid().describe('Stable budget id returned by finance_budget_list.'),
});

export const financeBudgetGetOutputSchema = z.object({
  budget: z.union([financeBudgetStatusSchema, financeBudgetStoredSchema]).nullable(),
  warning: z.string().nullable(),
  storedBudget: financeBudgetStoredSchema.nullable(),
});

export const financeBudgetCreateInputSchema = z
  .strictObject({
    categoryId: budgetCategoryIdSchema.describe(
      'Category UUID from finance_categories. Dry runs may also use a preview-category placeholder.',
    ),
    tagId: z
      .string()
      .uuid()
      .optional()
      .describe(
        'Set to budget a tag inside this category (the composition layer). Omit for the category budget itself, which is the breach line.',
      ),
    amountCents: z
      .number()
      .int()
      .positive()
      .describe('The spending limit for one period, in integer cents of the primary currency.'),
    cadence: financeBudgetCadenceSchema.describe(
      'This budget’s own cadence: weekly, monthly, quarterly or annual. Custom periods are not supported.',
    ),
    dryRun: z.boolean().default(false).describe('Project the budget without writing.'),
  })
  .superRefine((value, context) => {
    if (value.categoryId.startsWith('preview-category:') && !value.dryRun) {
      context.addIssue({
        code: 'custom',
        path: ['categoryId'],
        message: 'Preview categories are dry-run only.',
      });
    }
  })
  .describe(
    'Create or replace one budget: the category budget (omit tagId) or a tag budget nested inside that category (set tagId). Takes no currency. The sum of a category’s tag budgets may not exceed its category budget.',
  );

export const financeBudgetCreateOutputSchema = z.object({
  budget: financeBudgetStatusSchema.nullable(),
  created: z.boolean().describe('False when the existing budget for that category was updated.'),
  reason: z
    .enum(['unknown_category'])
    .nullable()
    .describe('Set instead of an error when the category id is not the caller’s.'),
  dryRun: z.boolean(),
  preview: z
    .object({
      categoryId: z.string(),
      categoryName: z.string(),
      budgets: z.array(
        z.object({
          id: z.string().nullable(),
          tagId: z.string().nullable(),
          amountCents: z.number().int(),
          cadence: financeBudgetCadenceSchema,
        }),
      ),
      validation: z.object({
        valid: z.boolean(),
        tagBudgetSumCents: z.number().int(),
        categoryBudgetCents: z.number().int().nullable(),
        overageCents: z.number().int(),
        message: z.string().nullable(),
      }),
    })
    .nullable(),
});

export const financeBudgetUpdateInputSchema = z
  .strictObject({
    budgetId: z.string().uuid(),
    amountCents: z.number().int().positive().optional(),
    cadence: financeBudgetCadenceSchema.optional(),
    dryRun: z.boolean().default(false),
  })
  .refine(
    (value) => value.amountCents !== undefined || value.cadence !== undefined,
    'Provide amountCents, cadence, or both.',
  );

export const financeBudgetUpdateOutputSchema = z.object({
  budget: financeBudgetStatusSchema.nullable(),
  dryRun: z.boolean(),
  preview: z
    .object({
      categoryId: z.string(),
      categoryName: z.string(),
      budgets: z.array(
        z.object({
          id: z.string(),
          tagId: z.string().nullable(),
          amountCents: z.number().int(),
          cadence: financeBudgetCadenceSchema,
        }),
      ),
      validation: z.object({
        valid: z.boolean(),
        tagBudgetSumCents: z.number().int(),
        categoryBudgetCents: z.number().int().nullable(),
        overageCents: z.number().int(),
        message: z.string().nullable(),
      }),
    })
    .nullable(),
});

export const financeBudgetDeleteInputSchema = z.strictObject({
  budgetId: z.string().uuid(),
  dryRun: z.boolean().default(false),
});

export const financeBudgetDeleteOutputSchema = z.object({
  removed: z.boolean(),
  dryRun: z.boolean(),
  preview: z.array(
    z.object({
      id: z.string(),
      categoryId: z.string(),
      categoryName: z.string(),
      tagId: z.string().nullable(),
      amountCents: z.number().int(),
      cadence: financeBudgetCadenceSchema,
    }),
  ),
});

export const financeBudgetSetInputSchema = z
  .strictObject({
    categoryId: budgetCategoryIdSchema.describe(
      'Category id from finance_categories or a dry-run placeholder.',
    ),
    amountCents: z
      .number()
      .int()
      .positive()
      .describe('The category budget for one period, in integer cents of the primary currency.'),
    cadence: financeBudgetCadenceSchema.describe('The category budget’s own cadence.'),
    tagBudgets: z
      .array(
        z.object({
          tagId: z.string().uuid().describe('Tag id from the tag tools.'),
          amountCents: z.number().int().positive(),
          cadence: financeBudgetCadenceSchema,
        }),
      )
      .describe(
        'The complete set of tag budgets inside this category. Tags omitted from the list lose their budget; the set replaces what is stored.',
      ),
    dryRun: z.boolean().default(false).describe('Project the replacement without writing.'),
  })
  .superRefine((value, context) => {
    if (value.categoryId.startsWith('preview-category:') && !value.dryRun) {
      context.addIssue({
        code: 'custom',
        path: ['categoryId'],
        message: 'Preview categories are dry-run only.',
      });
    }
  });

export const financeBudgetSetOutputSchema = z.object({
  budget: financeBudgetStatusSchema.nullable(),
  reason: z
    .enum(['unknown_category'])
    .nullable()
    .describe('Set instead of an error when the category id is not the caller’s.'),
  dryRun: z.boolean(),
  preview: z
    .object({
      categoryId: z.string(),
      categoryName: z.string(),
      budgets: z.array(
        z.object({
          id: z.string().nullable(),
          tagId: z.string().nullable(),
          amountCents: z.number().int(),
          cadence: financeBudgetCadenceSchema,
        }),
      ),
      validation: z.object({
        valid: z.boolean(),
        tagBudgetSumCents: z.number().int(),
        categoryBudgetCents: z.number().int(),
        overageCents: z.number().int(),
        message: z.string().nullable(),
      }),
    })
    .nullable(),
});

export const financePrimaryCurrencySetInputSchema = z.strictObject({
  currencyCode: primaryCurrencySchema,
  dryRun: z.boolean().default(false),
});

export const financePrimaryCurrencySetOutputSchema = z.object({
  primaryCurrency: z.string(),
  dryRun: z.boolean(),
  preview: z.object({
    previousCurrency: z.string().nullable(),
    affectedBudgets: z.array(
      z.object({
        id: z.string(),
        categoryId: z.string(),
        categoryName: z.string(),
        tagId: z.string().nullable(),
        tagName: z.string().nullable(),
        amountCents: z.number().int(),
        cadence: financeBudgetCadenceSchema,
      }),
    ),
  }),
});

// -- finance_categories --

export const financeCategoriesInputSchema = z.strictObject({});

export const financeCategoriesOutputSchema = z.object({
  categories: z.array(z.object({ id: z.string(), name: z.string() })),
  count: z.number().int().min(0),
});

// -- finance_transaction_upsert --

const sheetTransactionPayloadSchema = z.object({
  postedOn: isoDateSchema,
  account: z
    .string()
    .trim()
    .min(1)
    .describe('Sheet bank label or account UUID returned by finance_accounts.'),
  description: z.string().min(1).describe('Merchant text.'),
  amountCents: z.number().int().describe('Signed amount in cents; negative = outflow.'),
  currencyCode: accountCurrencySchema.describe('ISO-4217 currency code, e.g. GBP or USD.'),
  category: z
    .string()
    .nullable()
    .optional()
    .describe('Sheet Category name; blank/unknown → Uncategorized.'),
  tags: z.array(z.string()).optional().describe('Sheet Tags; comma-separated values also split.'),
  notes: z.string().max(2000).nullable().optional().describe('Sheet Notes.'),
  orderNumber: z.string().nullable().optional().describe('Sheet Order #; appended into notes.'),
  externalId: z.string().min(1).max(500).nullable().optional(),
  source: z
    .string()
    .nullable()
    .optional()
    .describe(
      'Required: plaid | starling | copilot-money. Anything else is rejected as invalid_source.',
    ),
  excluded: z.boolean().optional(),
  recurring: z.boolean().optional().describe('Sheet Recurring? column.'),
  transactionType: z.enum(['adjustment', 'debit', 'credit', 'transfer']).optional(),
  pending: z
    .boolean()
    .default(false)
    .describe('Not posted by the bank yet. Stored, and kept out of money totals until it posts.'),
  counterpartId: z
    .string()
    .uuid()
    .nullable()
    .optional()
    .describe(
      'Other leg of an internal transfer: an owned transaction on a different account. The link is mirrored on both rows; invalid targets are rejected as invalid_counterpart.',
    ),
  settledAmountCents: z
    .number()
    .int()
    .min(0)
    .nullable()
    .optional()
    .describe(
      'For a foreign-currency row, the amount actually charged in settledCurrencyCode, in cents. Budgets count the row at this amount; omit only when the record carries no settled amount.',
    ),
  settledCurrencyCode: accountCurrencySchema
    .nullable()
    .optional()
    .describe('ISO-4217 currency of settledAmountCents; set together with it.'),
});

export const financeTransactionUpsertInputSchema = sheetTransactionPayloadSchema.extend({
  accountMap: z
    .record(z.string(), financeAccountIdSchema)
    .optional()
    .describe('Explicit { "Sheet Label": "hominem-account-uuid" } overrides.'),
});

const sheetRejectionReasonSchema = z.enum([
  'unknown_account',
  'currency_mismatch',
  'invalid_posted_on',
  'invalid_amount',
  'invalid_currency',
  'invalid_source',
  'invalid_description',
  'invalid_counterpart',
  'unknown_item_key',
]);

export const financeTransactionUpsertOutputSchema = z.object({
  id: z.string().nullable(),
  created: z.boolean(),
  accountId: z.string().nullable(),
  reason: sheetRejectionReasonSchema
    .nullable()
    .describe('Row-level rejection reason; null when the row was accepted.'),
});

// -- finance_transactions_import --

export const financeTransactionsImportInputSchema = z.object({
  transactions: z
    .array(sheetTransactionPayloadSchema.passthrough())
    .min(1)
    .max(1000)
    .describe('Batch of sheet rows, in order, max 1000 per call.'),
  mode: z.enum(['append', 'replace']).default('append'),
  dryRun: z.boolean().default(false).describe('Validate and report without writing.'),
  overwriteAnnotations: z
    .boolean()
    .optional()
    .describe(
      'When true, allow existing plaid or starling rows to replace category, tags, and notes that no person set. Defaults to false. New rows and copilot-money rows retain normal import behavior.',
    ),
  iUnderstand: z
    .boolean()
    .default(false)
    .describe('Explicit confirmation for mode: "replace", which wipes the store first.'),
  accountMap: z
    .record(z.string(), financeAccountIdSchema)
    .optional()
    .describe('Explicit { "Sheet Label": "hominem-account-uuid" } overrides.'),
});

export const financeTransactionsImportOutputSchema = z.object({
  received: z.number().int().min(0),
  upserted: z.number().int().min(0),
  created: z.number().int().min(0),
  updated: z.number().int().min(0),
  rejected: z.array(
    z.object({
      index: z.number().int().min(0),
      reason: sheetRejectionReasonSchema,
      key: z.string().optional(),
    }),
  ),
  accountsAutoProvisioned: z.array(z.string()),
  dryRun: z.boolean(),
});

// -- finance_transaction_delete --

export const financeTransactionMoveInputSchema = z.strictObject({
  ids: z.array(z.string().uuid()).min(1).max(200),
  toAccount: z.string().uuid(),
});

export const financeTransactionMoveOutputSchema = z.object({
  moved: z.array(z.string()),
  count: z.number().int(),
  accountId: z.string(),
  notFound: z.array(z.string()),
});

export const financeTransactionDeleteInputSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(200).describe('Transaction ids to delete (1–200).'),
  iUnderstand: z
    .boolean()
    .default(false)
    .describe('Must be true. This flag is the confirmation contract; the server never elicits.'),
});

export const financeTransactionDeleteOutputSchema = z.object({
  deleted: z.array(
    z.object({
      id: z.string(),
      postedOn: z.string(),
      accountId: z.string(),
      description: z.string().nullable(),
      amount: z.number(),
      currencyCode: z.string(),
    }),
  ),
  notFound: z.array(z.string()),
});

// -- finance_tag_rename / finance_tag_merge --

const tagMutationReasonSchema = z
  .enum(['invalid_name', 'target_exists', 'unknown_tag'])
  .describe('Stable machine-readable reason; null when the mutation succeeded.');

const tagMutationOutputShape = {
  assignmentsMoved: z.number().int().min(0),
  tag: z.object({ id: z.string(), name: z.string() }).nullable(),
  reason: tagMutationReasonSchema.nullable(),
};

export const financeTagRenameInputSchema = z.object({
  from: z.string().min(1).describe('Existing tag name, matched case-insensitively.'),
  to: z.string().min(1).describe('New display name.'),
});

export const financeTagRenameOutputSchema = z.object({
  assignmentsMoved: z.number().int().min(0),
  tag: z.object({ id: z.string(), name: z.string() }).nullable(),
  reason: tagMutationReasonSchema.nullable(),
});

export const financeTagMergeInputSchema = z.object({
  from: z.string().min(1).describe('Tag to fold away, matched case-insensitively.'),
  into: z.string().min(1).describe('Tag to keep, matched case-insensitively.'),
});

export const financeTagMergeOutputSchema = z.object(tagMutationOutputShape);

// -- finance_category_create / finance_category_merge / finance_category_tag_breakdown --

const categoryMergeReasonSchema = z
  .enum(['protected_category', 'unknown_category', 'untagged_sources', 'unrepointed_rules'])
  .describe(
    'Stable machine-readable reason; null when the merge succeeded. untagged_sources and unrepointed_rules mean the merge refused before moving anything.',
  );

const categoryRefSchema = z.object({ id: z.string(), name: z.string() });

const categoryRuleRefSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: categoryRefSchema.describe('The source category this rule still files into.'),
});

/** What a category may be called, whichever surface is naming it. */
export const financeCategoryNameSchema = z
  .string()
  .trim()
  .min(1, 'invalid_name')
  .describe('Category name.');

export const financeCategoryCreateInputSchema = z.object({
  name: financeCategoryNameSchema,
  dryRun: z.boolean().default(false).describe('Report the outcome without writing.'),
});

export const financeCategoryCreateOutputSchema = z.object({
  id: z
    .string()
    .nullable()
    .describe('Category id; dry-runs return a stable, non-persistent placeholder.'),
  name: z.string(),
  created: z.boolean(),
  dryRun: z.boolean(),
});

export const financeCategoryMergeInputSchema = z.object({
  from: z
    .union([z.string().min(1), z.array(z.string().min(1)).min(1)])
    .describe('One or more categories to fold away, by name or id.'),
  into: z.string().min(1).describe('Category to keep, by name or id.'),
  stage: z
    .enum(['all', 'preserve', 'repoint', 'merge'])
    .default('all')
    .describe(
      'Which stage of the ordered flow to run: all (default, preserve → repoint → merge in one transaction), or a single stage so the ordering can be driven step by step. The merge stage refuses if a source is untagged or a rule still names one.',
    ),
  dryRun: z.boolean().default(false).describe('Report the selected stage without writing.'),
});

const categoryBudgetMergeSchema = z.object({
  budget: z
    .object({ amount: z.number(), cadence: z.enum(['weekly', 'monthly', 'quarterly', 'annual']) })
    .nullable(),
  sourceBudgetCount: z.number().int().min(0),
  tagBudgets: z.array(
    z.object({
      tagId: z.string().uuid(),
      amount: z.number(),
      cadence: z.enum(['weekly', 'monthly', 'quarterly', 'annual']),
    }),
  ),
  monthlyRunwayBudgets: z.array(z.object({ currencyCode: z.string(), amount: z.number() })),
});

export const financeCategoryMergeOutputSchema = z.object({
  transactionsReassigned: z.number().int().min(0),
  category: categoryRefSchema.nullable(),
  removedCategory: categoryRefSchema.nullable(),
  removedCategories: z.array(categoryRefSchema),
  reason: categoryMergeReasonSchema.nullable(),
  untaggedSources: z
    .array(categoryRefSchema)
    .describe('Sources with untagged transactions; non-empty means nothing was merged.'),
  blockedRules: z
    .array(categoryRuleRefSchema)
    .describe('Rules still naming a source category; non-empty means nothing was merged.'),
  steps: z
    .object({
      preserveTags: z.object({
        tags: z.array(
          z.object({
            category: categoryRefSchema,
            tag: z.object({ id: z.string().nullable(), name: z.string() }),
            tagCreated: z.boolean(),
            transactionsTagged: z.number().int().min(0),
          }),
        ),
        transactionsTagged: z.number().int().min(0),
      }),
      repointRules: z.object({ repointed: z.array(categoryRuleRefSchema) }),
      merge: z.object({
        transactionsReassigned: z.number().int().min(0),
        removedCategories: z.array(categoryRefSchema),
        untaggedSources: z.array(categoryRefSchema),
        blockedRules: z.array(categoryRuleRefSchema),
        budgetMerge: categoryBudgetMergeSchema,
      }),
    })
    .nullable()
    .describe('The three ordered stages: preserve tags → repoint rules → merge.'),
  currencyTotals: z.array(
    z.object({
      currencyCode: z.string(),
      before: z.number(),
      after: z.number(),
    }),
  ),
  totalsUnchanged: z.boolean(),
  budgetMerge: categoryBudgetMergeSchema,
  warnings: z.array(z.string()).describe('External rule sources are not visible to this API.'),
  dryRun: z.boolean(),
});

export const financeCategoryTagBreakdownInputSchema = z
  .strictObject({
    category: z.string().min(1).describe('Category name or id to drill into.'),
    from: isoDateSchema
      .optional()
      .describe('Inclusive ISO calendar date (YYYY-MM-DD); defaults to 30 days ago.'),
    to: isoDateSchema
      .optional()
      .describe('Inclusive ISO calendar date (YYYY-MM-DD); defaults to today.'),
    limit: mcpLimitSchema.default(25).describe('Maximum tag buckets to return.'),
  })
  .superRefine(rejectInvertedRange);

export const financeCategoryTagBreakdownOutputSchema = z.object({
  category: categoryRefSchema,
  from: z.string(),
  to: z.string(),
  currencyCode: z.string().nullable(),
  tags: z.array(
    z.object({
      tagId: z.string().nullable().describe('null is the untagged bucket.'),
      tagName: z.string(),
      currencyCode: z.string(),
      spent: z.number(),
      transactionCount: z.number().int().min(0),
    }),
  ),
  totals: z.array(
    z.object({
      currencyCode: z.string(),
      spent: z.number(),
      transactionCount: z.number().int().min(0),
    }),
  ),
  warnings: z.array(z.string()),
});

// -- finance_rules / finance_rule_create / finance_rule_update / finance_rule_delete --

const financeRuleReasonSchema = z
  .enum(['duplicate_name', 'invalid_name', 'invalid_pattern', 'unknown_category', 'unknown_rule'])
  .describe('Stable machine-readable reason; null when the mutation succeeded.');

const financeRuleSchema = z.object({
  id: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  priority: z.number().int(),
  matchMode: z.enum(['exact', 'contains', 'regex']),
  matchPattern: z.string(),
  category: categoryRefSchema.describe('The category matched transactions are filed into.'),
});

export const financeRulesInputSchema = z.strictObject({});

export const financeRulesOutputSchema = z.object({
  rules: z.array(financeRuleSchema),
  count: z.number().int().min(0),
});

export const financeRuleCreateInputSchema = z.object({
  name: z.string().trim().min(1, 'invalid_name').describe('Rule name, unique per owner.'),
  category: z.string().min(1).describe('Category to file matches into, by name or id.'),
  matchPattern: z.string().trim().min(1, 'invalid_pattern').describe('Text to match.'),
  matchMode: z
    .enum(['exact', 'contains', 'regex'])
    .default('contains')
    .describe('How matchPattern is compared against a transaction description.'),
  enabled: z.boolean().default(true),
  priority: z.number().int().default(100).describe('Lower runs first.'),
});

export const financeRuleCreateOutputSchema = z.object({
  rule: financeRuleSchema.nullable(),
  reason: financeRuleReasonSchema.nullable(),
});

export const financeRuleUpdateInputSchema = z.object({
  rule: z.string().min(1).describe('Rule name or id.'),
  name: z.string().trim().min(1, 'invalid_name').optional(),
  category: z
    .string()
    .min(1)
    .optional()
    .describe('Repoint the rule at this category, by name or id.'),
  matchPattern: z.string().trim().min(1, 'invalid_pattern').optional(),
  matchMode: z.enum(['exact', 'contains', 'regex']).optional(),
  enabled: z.boolean().optional(),
  priority: z.number().int().optional(),
});

export const financeRuleUpdateOutputSchema = z.object({
  rule: financeRuleSchema.nullable(),
  reason: financeRuleReasonSchema.nullable(),
});

export const financeRuleDeleteInputSchema = z.object({
  rule: z.string().min(1).describe('Rule name or id.'),
});

export const financeRuleDeleteOutputSchema = z.object({
  deleted: z.object({ id: z.string(), name: z.string() }).nullable(),
  reason: financeRuleReasonSchema.nullable(),
});

export const financeCategoryDeleteInputSchema = z.object({
  category: z.string().trim().min(1).describe('Category name or id.'),
});

export const financeCategoryDeleteOutputSchema = z.object({
  deleted: z.object({ id: z.string(), name: z.string() }),
});

// -- finance_account_update --

const accountUpdateReasonSchema = z
  .enum([
    'currency_immutable',
    'identity_conflict',
    'identity_requires_provider',
    'invalid_name',
    'invalid_status_transition',
    'name_conflict',
    'unknown_account',
  ])
  .describe('Stable machine-readable reason; null when the update was accepted.');

export const financeAccountUpdateInputSchema = z.object({
  accountId: z
    .string()
    .uuid()
    .describe('Stable account id — names are mutable, so updates address by id, never by name.'),
  name: z
    .string()
    .optional()
    .describe('New display name; must stay unique per owner (case-insensitive).'),
  institution: z.string().nullable().optional().describe('Institution name; null clears it.'),
  accountNumber: z.string().nullable().optional().describe('Mask / last digits; null clears it.'),
  provider: z
    .string()
    .nullable()
    .optional()
    .describe(
      'Sync provider slug, normalized to lowercase; null clears it. Clearing it with a providerAccountId still set is refused.',
    ),
  providerAccountId: z
    .string()
    .nullable()
    .optional()
    .describe(
      'Bank-side account id; null clears it. Unique per user alongside provider — clashes are refused with identity_conflict.',
    ),
  accountType: accountTypeSchema.optional(),
  status: z
    .enum(['open', 'closed', 'historical', 'unknown'])
    .optional()
    .describe('Lifecycle status; transitions are unrestricted.'),
  currencyCode: accountCurrencySchema
    .optional()
    .describe('Immutable through this tool — any change is refused with currency_immutable.'),
  allowedCurrencies: z
    .array(accountCurrencySchema)
    .optional()
    .describe('Full set of currencies this account may hold; currencyCode is always included.'),
  includeInNetWorth: z
    .boolean()
    .optional()
    .describe(
      'Whether the account counts toward finance_net_worth totals. Omit to leave it unchanged; independent of status.',
    ),
  dryRun: z.boolean().default(false).describe('Project the change set without applying it.'),
});

export const financeAccountUpdateOutputSchema = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
  currencyCode: z.string().nullable(),
  allowedCurrencies: z.array(z.string()).max(500).nullable(),
  status: z.string().nullable(),
  includeInNetWorth: z.boolean().nullable().describe('Stored flag after the update.'),
  updated: z
    .boolean()
    .describe(
      'True when changes were applied or projected by a dry run; false when nothing changed.',
    ),
  dryRun: z.boolean(),
  changes: z
    .record(z.string(), z.tuple([z.string().nullable(), z.string().nullable()]))
    .describe('Each altered field mapped to [from, to] — the audit record.'),
  reason: accountUpdateReasonSchema.nullable(),
});

// -- finance_bill_* (the Bills register: reference data plus read-time derivation) --

const financeBillKindSchema = z.enum([
  'electricity',
  'heating',
  'water',
  'broadband',
  'council_tax',
  'insurance',
  'rent',
  'other',
]);

const financeBillPaymentMethodSchema = z.enum([
  'direct_debit',
  'pay_as_you_go',
  'card',
  'manual',
  'other',
]);

const financeBillAmountModelSchema = z.enum(['fixed', 'variable', 'top_up']);

const financeBillCadenceSchema = z.enum(['weekly', 'monthly', 'quarterly', 'annual', 'one_off']);

const financeBillStatusSchema = z.enum(['active', 'paused', 'closed']);

const financeBillTypeSchema = z.enum(['suggested', 'confirmed', 'cancelled']);

const financeBillSupplyStatusSchema = z.enum(['connected', 'disconnected', 'unknown']);

const financeBillBalanceSourceSchema = z.enum(['agent_portal', 'user_report', 'meter_photo']);

const financeBillStoredSchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string(),
  providerName: z.string().nullable(),
  kind: financeBillKindSchema,
  accountNumber: z.string().nullable(),
  paymentMethod: financeBillPaymentMethodSchema,
  amountModel: financeBillAmountModelSchema,
  expectedAmountCents: z.number().int().min(0).nullable(),
  currencyCode: z.string(),
  cadence: financeBillCadenceSchema.nullable(),
  dueDay: z.number().int().min(1).max(31).nullable(),
  dueDate: z.string().nullable(),
  anchorDate: z.string().nullable(),
  status: financeBillStatusSchema,
  type: financeBillTypeSchema,
  isDismissed: z.boolean(),
  lastDismissedAt: z.string().nullable(),
  merchantMatch: z.array(z.string()),
  staleAfterHours: z.number().int().positive(),
  paygWarnDays: z.number().int().positive(),
  notes: z.string().nullable(),
  accountId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const financeBillLastPaidSchema = z.object({
  transactionId: z.string(),
  postedOn: z.string(),
  amount: z.number(),
  currencyCode: z.string(),
});

const financeBillPaygSchema = z.object({
  latestBalanceCents: z.number().int(),
  latestCheckedAt: z.string(),
  supplyStatus: financeBillSupplyStatusSchema,
  meterReadingKwh: z.number().nullable(),
  dailyBurnCents: z.number().nullable(),
  daysRemaining: z.number().nullable(),
  estimatedRunOutDate: z.string().nullable(),
  isStale: z.boolean(),
  isLow: z.boolean(),
});

const financeBillDetailSchema = financeBillStoredSchema.extend({
  nextDueDate: z
    .string()
    .nullable()
    .describe('Computed at read time from the cadence and due day; never stored.'),
  lastPaid: financeBillLastPaidSchema
    .nullable()
    .describe('The latest matched transaction; null when none has been claimed.'),
  payg: financeBillPaygSchema
    .nullable()
    .describe('Pay-as-you-go derivation; null on bills that are not top-up.'),
});

const financeBillBalanceEntrySchema = z.object({
  id: z.string(),
  userId: z.string(),
  billId: z.string(),
  checkedAt: z.string(),
  createdAt: z.string(),
  balanceCents: z
    .number()
    .int()
    .describe('Signed: a disconnected supply can sit at a negative balance.'),
  meterReadingKwh: z.number().nullable(),
  supplyStatus: financeBillSupplyStatusSchema,
  source: financeBillBalanceSourceSchema,
  note: z.string().nullable(),
});

const financeBillDetailWithLogSchema = financeBillDetailSchema.extend({
  recentEntries: z
    .array(financeBillBalanceEntrySchema)
    .describe('The balance log, most recent first; empty on bills that are not top-up.'),
});

const financeBillWriteFields = {
  name: z.string().trim().min(1).describe('Display name of the bill.'),
  providerName: z.string().trim().min(1).optional().describe('Supplier name as billed.'),
  kind: financeBillKindSchema.describe('What the bill is for.'),
  accountNumber: z
    .string()
    .optional()
    .describe('Stored and returned verbatim: account numbers, customer references, meter serials.'),
  paymentMethod: financeBillPaymentMethodSchema.describe('How the bill is paid.'),
  amountModel: financeBillAmountModelSchema.describe(
    'fixed bills carry an expected amount, variable bills omit it, top-up bills carry the typical top-up amount.',
  ),
  expectedAmountCents: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Omit for a variable bill; the typical top-up amount on a top-up bill.'),
  currencyCode: accountCurrencySchema.describe('ISO 4217 currency code, e.g. GBP.'),
  cadence: financeBillCadenceSchema
    .optional()
    .describe('Omit for no recurrence — always omitted on a top-up bill.'),
  dueDay: z
    .number()
    .int()
    .min(1)
    .max(31)
    .optional()
    .describe('1–31; a short month clamps the computed due date to its last day.'),
  dueDate: isoDateSchema.optional().describe('The due date of a one_off bill as YYYY-MM-DD.'),
  anchorDate: isoDateSchema
    .optional()
    .describe('Reference point weekly, quarterly and annual cadences step from.'),
  status: financeBillStatusSchema
    .default('active')
    .describe('active, paused, or closed; closed is bookkeeping, not deletion.'),
  type: financeBillTypeSchema
    .default('confirmed')
    .describe('Detection lifecycle: suggested, confirmed, or cancelled (terminal).'),
  isDismissed: z
    .boolean()
    .default(false)
    .describe('Dismissal lives on the suggested row itself; confirming clears it.'),
  merchantMatch: z
    .array(z.string().min(1))
    .default([])
    .describe(
      'Every string that identifies this supplier in a feed; a transaction matches when any one of them is a case-insensitive substring of its merchant name or description.',
    ),
  staleAfterHours: z
    .number()
    .int()
    .positive()
    .default(48)
    .describe(
      'Top-up only: hours after the latest balance entry at which the balance is flagged stale.',
    ),
  paygWarnDays: z
    .number()
    .int()
    .positive()
    .default(7)
    .describe('Top-up only: low-balance warning threshold in days of credit remaining, not money.'),
  notes: z.string().optional().describe('Free-text notes.'),
  accountId: z
    .string()
    .uuid()
    .optional()
    .describe('Linked finance account; the bill never moves money on it.'),
};

export const financeBillCreateInputSchema = z.strictObject(financeBillWriteFields);

export const financeBillCreateOutputSchema = z.object({
  bill: financeBillDetailSchema,
});

export const financeBillListInputSchema = z.strictObject({
  status: financeBillStatusSchema.optional(),
  type: financeBillTypeSchema.optional(),
  kind: financeBillKindSchema.optional(),
  limit: mcpLimitSchema.default(20),
});

export const financeBillListOutputSchema = z.object({
  bills: z.array(financeBillDetailSchema),
  count: z.number().int().min(0),
});

export const financeBillGetInputSchema = z.strictObject({
  billId: z.string().uuid().describe('Stable bill id returned by finance_bill_list.'),
});

export const financeBillGetOutputSchema = z.object({
  bill: financeBillDetailWithLogSchema.nullable(),
});

const financeBillPatchFields = {
  name: financeBillWriteFields.name.optional(),
  providerName: financeBillWriteFields.providerName.nullable(),
  kind: financeBillKindSchema.optional(),
  accountNumber: financeBillWriteFields.accountNumber.nullable(),
  paymentMethod: financeBillPaymentMethodSchema.optional(),
  amountModel: financeBillAmountModelSchema.optional(),
  expectedAmountCents: financeBillWriteFields.expectedAmountCents.nullable(),
  currencyCode: financeBillWriteFields.currencyCode.optional(),
  cadence: financeBillCadenceSchema.nullable().optional(),
  dueDay: financeBillWriteFields.dueDay.nullable(),
  dueDate: financeBillWriteFields.dueDate.nullable(),
  anchorDate: financeBillWriteFields.anchorDate.nullable(),
  status: financeBillStatusSchema.optional(),
  type: financeBillTypeSchema.optional(),
  isDismissed: z.boolean().optional(),
  merchantMatch: z.array(z.string().min(1)).optional(),
  staleAfterHours: z.number().int().positive().optional(),
  paygWarnDays: z.number().int().positive().optional(),
  notes: financeBillWriteFields.notes.nullable(),
  accountId: financeBillWriteFields.accountId.nullable(),
};

export const financeBillUpdateInputSchema = z
  .strictObject({
    billId: z.string().uuid().describe('Stable bill id returned by finance_bill_list.'),
    ...financeBillPatchFields,
  })
  .superRefine((value, context) => {
    const { billId: _billId, ...patch } = value;
    if (Object.keys(patch).length === 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Set at least one field to update.',
        path: [],
      });
    }
  });

export const financeBillUpdateOutputSchema = z.object({
  bill: financeBillDetailSchema.nullable(),
});

export const financeBillDeleteInputSchema = z.strictObject({
  billId: z.string().uuid().describe('Stable bill id returned by finance_bill_list.'),
  dryRun: z.boolean().default(false),
});

export const financeBillDeleteOutputSchema = z.object({
  removed: z.boolean(),
  dryRun: z.boolean(),
  preview: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      balanceEntryCount: z.number().int().min(0),
    }),
  ),
});

export const financeBillLogBalanceInputSchema = z.strictObject({
  billId: z.string().uuid().describe('Stable bill id returned by finance_bill_list.'),
  checkedAt: z.iso
    .datetime({ offset: true })
    .describe('When the balance was observed; corrections are new rows, never edits.'),
  balanceCents: z
    .number()
    .int()
    .describe('Signed balance in minor units; negative when the supply sits in debt.'),
  meterReadingKwh: z.number().optional().describe('A meter reading is a measurement, not money.'),
  supplyStatus: financeBillSupplyStatusSchema,
  source: financeBillBalanceSourceSchema.describe(
    'Where the observation came from: the supplier portal, the user, or a meter photo.',
  ),
  note: z.string().optional(),
});

export const financeBillLogBalanceOutputSchema = z.object({
  entry: financeBillBalanceEntrySchema.nullable(),
  bill: financeBillDetailWithLogSchema.nullable(),
});
