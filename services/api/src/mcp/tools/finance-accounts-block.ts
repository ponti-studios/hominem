import { MAX_LIST_ROWS, type BlockDraft } from '@hominem/chat';
import type { z } from 'zod';

import { financeMcpAccountsOutputSchema } from '../../schemas/finance.schema';

type AccountsReport = z.infer<typeof financeMcpAccountsOutputSchema>;

function accountSubtitle(account: AccountsReport['accounts'][number]): string {
  const type = account.accountType.replaceAll('_', ' ');
  return account.lifecycleStatus === 'open' ? type : `${account.lifecycleStatus} ${type}`;
}

/** Finance accounts as a clickable list of account pages. */
export function financeAccountsBlock(output: unknown): BlockDraft | null {
  const parsed = financeMcpAccountsOutputSchema.safeParse(output);
  if (!parsed.success || parsed.data.accounts.length === 0) return null;
  const accounts = parsed.data.accounts;

  return {
    type: 'list',
    version: 1,
    fallback: `Finance accounts: ${accounts.map((account) => account.name).join(', ')}.`,
    data: {
      title: 'Accounts',
      rows: accounts.slice(0, MAX_LIST_ROWS).map((account) => ({
        id: account.id,
        title: account.name,
        subtitle: accountSubtitle(account),
        href: `/finance/accounts/${account.id}`,
        value: { kind: 'money', amount: account.balance, currency: account.currencyCode },
      })),
      totalRows: parsed.data.totalCount,
    },
  };
}
