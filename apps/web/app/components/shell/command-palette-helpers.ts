import type { AccountListOutput, TransactionListOutput } from '@hominem/rpc/finance';

import type { PaletteItem } from '~/lib/navigation';
import { formatCurrency } from '~/modules/finance/lib/number.utils';

type FinanceResult = {
  key: string;
  label: string;
  detail: string;
  path: string;
  kind: 'account' | 'transaction';
};
export type PaletteResult = PaletteItem | FinanceResult;
export type AmountSearch = { min: number; max: number };

export const KIND_LABEL: Record<string, string> = {
  account: 'Accounts',
  transaction: 'Transactions',
  domain: 'Domains',
  page: 'Pages',
  action: 'Actions',
};

export function normalize(value: string) {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .trim();
}

function editDistance(left: string, right: string) {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    let diagonal = previous[0] ?? 0;
    previous[0] = row;
    for (let column = 1; column <= right.length; column += 1) {
      const above = previous[column] ?? 0;
      previous[column] = Math.min(
        above + 1,
        (previous[column - 1] ?? 0) + 1,
        diagonal + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return previous[right.length] ?? Number.POSITIVE_INFINITY;
}

function fuzzyIncludes(text: string, query: string) {
  if (text.includes(query)) return true;
  if (query.length < 4) return false;
  const threshold = query.length >= 8 ? 2 : 1;
  return text.split(/\s+/).some((token) => editDistance(token, query) <= threshold);
}

export function parseAmountSearch(query: string): AmountSearch | null {
  const match = query.match(
    /^\$?([\d,]+(?:\.\d{1,2})?)(?:\s*(?:-|to)\s*\$?([\d,]+(?:\.\d{1,2})?))?$/i,
  );
  if (!match) return null;
  const first = Number(match[1]?.replaceAll(',', ''));
  const second = match[2] ? Number(match[2].replaceAll(',', '')) : first;
  return Number.isFinite(first) && Number.isFinite(second)
    ? { min: Math.min(first, second), max: Math.max(first, second) }
    : null;
}

export function isPaletteItem(result: PaletteResult): result is PaletteItem {
  return result.kind === 'domain' || result.kind === 'page' || result.kind === 'action';
}

export function getEmptyMessage(query: string) {
  if (query.trim().length < 2) return 'Search transactions, accounts, or anything to jump to.';
  return `No matches for “${query}”.`;
}

export function searchAccounts(
  accounts: AccountListOutput['accounts'] | undefined,
  readyToSearch: boolean,
  amountSearch: AmountSearch | null,
  financeQuery: string,
): AccountListOutput['accounts'] {
  if (!readyToSearch || amountSearch) return [];
  return (accounts ?? []).filter((account) =>
    fuzzyIncludes(normalize(`${account.name} ${account.accountType}`), financeQuery),
  );
}

export function selectTransactions(
  readyToSearch: boolean,
  financeSearch: string,
  financeQuery: string,
  data: TransactionListOutput | undefined,
): TransactionListOutput['data'] {
  return readyToSearch && financeSearch === financeQuery ? (data?.data ?? []) : [];
}

export function buildTransactionParams(
  amountSearch: AmountSearch | null,
  financeSearch: string,
): URLSearchParams {
  const params = new URLSearchParams();
  if (amountSearch) {
    params.set('min', String(amountSearch.min));
    params.set('max', String(amountSearch.max));
  } else if (financeSearch) {
    params.set('search', financeSearch);
  }
  return params;
}

export function buildResults(
  accounts: AccountListOutput['accounts'],
  transactions: TransactionListOutput['data'],
  transactionParams: URLSearchParams,
  navigation: PaletteItem[],
): PaletteResult[] {
  return [
    ...accounts.map((account) => ({
      key: `account:${account.id}`,
      label: account.name,
      detail: `${account.accountType} · ${account.currencyCode}`,
      path: `/finance/accounts/${account.id}`,
      kind: 'account' as const,
    })),
    ...transactions.map((transaction) => {
      const params = new URLSearchParams(transactionParams);
      params.set('transactionId', transaction.id);
      return {
        key: `transaction:${transaction.id}`,
        label: transaction.merchantName || transaction.description || 'Transaction',
        detail: `${transaction.postedOn.slice(0, 10)} · ${transaction.accountName} · ${formatCurrency(transaction.amount, transaction.currencyCode)}`,
        path: `/finance/transactions?${params.toString()}`,
        kind: 'transaction' as const,
      };
    }),
    ...navigation,
  ];
}

export function handlePaletteKeyDown({
  activeIndex,
  event,
  go,
  query,
  results,
  setActive,
}: {
  activeIndex: number;
  event: React.KeyboardEvent<HTMLInputElement>;
  go: (path: string) => void;
  query: string;
  results: PaletteResult[];
  setActive: React.Dispatch<React.SetStateAction<number>>;
}) {
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    if (results.length) setActive((current) => Math.min(current + 1, results.length - 1));
    return;
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault();
    if (results.length) setActive((current) => Math.max(current - 1, 0));
    return;
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    const result = results[activeIndex];
    if (result) go(result.path);
    else if (query.trim()) go(`/finance/transactions?search=${encodeURIComponent(query.trim())}`);
  }
}

export function isFinanceSearching({
  accountsLoading,
  financeQuery,
  financeSearch,
  readyToSearch,
  transactionsLoading,
}: {
  accountsLoading: boolean;
  financeQuery: string;
  financeSearch: string;
  readyToSearch: boolean;
  transactionsLoading: boolean;
}) {
  return (
    readyToSearch && (financeSearch !== financeQuery || accountsLoading || transactionsLoading)
  );
}
