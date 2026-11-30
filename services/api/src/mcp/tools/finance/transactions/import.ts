import { importFinanceTransactions } from '../../../../application/finance.service';
import {
  financeTransactionsImportInputSchema,
  financeTransactionsImportOutputSchema,
} from '../../../../schemas/finance.schema';
import { defineMcpTool } from '../../../tool-registry';

export const financeTransactionsImportTool = defineMcpTool(
  {
    readOnly: false,
    scopes: ['finance:write'],
    destructive: true,
    idempotent: true,
    standaloneWrite: true,
    requiresConfirmation: true,
    name: 'finance_transactions_import',
    title: 'Finance Transactions Import',
    description:
      'Batch upsert for backfills and daily deltas (max 1000 rows per call). Append preserves category, tags, and notes on existing plaid or starling rows unless overwriteAnnotations is true; Values a person set are never replaced, even with overwriteAnnotations. Replace deletes all of this user’s finance transactions before inserting, requires iUnderstand: true, and refuses the whole replace if any row is rejected or any existing transaction carries a hand edit. dryRun validates and reports the projected result without writing.',
    inputSchema: financeTransactionsImportInputSchema,
    outputSchema: financeTransactionsImportOutputSchema,
    resultCap: 1000,
    guidance: {
      whenToUse: 'Backfilling sheet history or pushing daily deltas.',
      whenNotToUse: 'Do not use mode replace without explicit confirmation.',
      dependencies: [
        { tool: 'finance_accounts', reason: 'build the sheet-label map', provides: ['id'] },
      ],
    },
    preview: async (_ownerUserId, input) => {
      const parsed = financeTransactionsImportInputSchema.safeParse(input);
      if (!parsed.success) return null;
      const { mode, dryRun, iUnderstand, transactions } = parsed.data;
      if (mode !== 'replace' || dryRun || iUnderstand) return null;
      return { mode: 'replace', count: transactions.length, dryRun };
    },
  },
  async (ownerUserId, input) => ({
    ...(await importFinanceTransactions(ownerUserId, input)),
    dryRun: input.dryRun,
  }),
);
