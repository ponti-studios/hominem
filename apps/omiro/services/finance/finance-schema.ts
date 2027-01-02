import type {
  AccountAllOutput,
  AccountLedgerOutput,
  AccountWithTransactions,
  ManagedCategoriesOutput,
  TransactionListOutput,
  TransactionOptionsOutput,
  TransferPairsOutput,
} from '@hominem/rpc/finance';
import { z } from 'zod';

const nullableText = z.string().nullable();

export const financeAccountSchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string(),
  accountType: z.string(),
  currencyCode: z.string(),
  currentBalance: z.number().nullable(),
  archived: z.boolean(),
  transactions: z.array(
    z.object({
      id: z.string(),
      userId: z.string(),
      accountId: z.string(),
      amount: z.number(),
      description: nullableText,
      postedOn: z.string(),
      merchantName: nullableText,
      currencyCode: z.string(),
    }),
  ),
}) satisfies z.ZodType<AccountWithTransactions>;

export const financeAccountsSchema = z.object({
  accounts: z.array(financeAccountSchema),
}) satisfies z.ZodType<AccountAllOutput>;

export const accountLedgerSchema = z.object({ balance: z.number() }) satisfies z.ZodType<
  Pick<AccountLedgerOutput, 'balance'>
>;

export type FinanceTransaction = TransactionListOutput['data'][number];

export const financeTransactionSchema = z.object({
  id: z.string(),
  userId: z.string(),
  accountId: z.string(),
  accountName: z.string(),
  amount: z.number(),
  description: nullableText,
  postedOn: z.string(),
  merchantName: nullableText,
  currencyCode: z.string(),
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
}) satisfies z.ZodType<FinanceTransaction>;

export const transactionPageSchema = z.object({
  data: z.array(financeTransactionSchema),
  filteredCount: z.number(),
  totalUserCount: z.number(),
  nextCursor: nullableText,
}) satisfies z.ZodType<TransactionListOutput>;

const optionSchema = z.object({ id: z.string(), name: z.string() });

export type FinanceOption = z.infer<typeof optionSchema>;

export const transactionOptionsSchema = z.object({
  categories: z.array(optionSchema),
  tags: z.array(optionSchema),
}) satisfies z.ZodType<TransactionOptionsOutput>;

export const merchantRulesSchema = z.object({
  rulebook: z
    .object({
      merchantRules: z.array(z.object({ merchant: z.string(), category: z.string() })),
    })
    .nullable(),
});

const transferLegSchema = z.object({
  transactionId: z.string(),
  accountId: z.string(),
  accountName: z.string(),
  postedOn: z.string(),
  description: nullableText,
  amount: z.number(),
  currencyCode: z.string(),
  markedTransfer: z.boolean(),
});

export const transferPairsSchema = z.object({
  pairs: z.array(
    z.object({ absoluteAmount: z.number(), from: transferLegSchema, to: transferLegSchema }),
  ),
}) satisfies z.ZodType<TransferPairsOutput>;

export type TransferPair = TransferPairsOutput['pairs'][number];

export const managedCategoriesSchema = z.object({
  categories: z.array(optionSchema.extend({ transactionCount: z.number() })),
}) satisfies z.ZodType<ManagedCategoriesOutput>;

export type ManagedCategory = ManagedCategoriesOutput['categories'][number];
