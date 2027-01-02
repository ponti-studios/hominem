import type { FinanceOption } from '~/services/finance/finance-schema';
import type { TransactionListQuery } from '~/services/finance/use-transactions';

import { formatShortDay } from './finance-format';
import { parseAmount } from './transactions-model';

/** What narrows the list. An empty text means "not filtered"; days are `YYYY-MM-DD`. */
export interface TransactionFilters {
  accountIds: string[];
  category: string;
  from: string;
  max: string;
  min: string;
  search: string;
  sort: 'newest' | 'oldest' | 'biggest' | 'smallest';
  status: 'all' | 'uncategorized' | 'excluded';
  tag: string;
  to: string;
  type: 'all' | 'income' | 'expense' | 'transfer';
}

export const NO_FILTERS: TransactionFilters = {
  accountIds: [],
  category: '',
  from: '',
  max: '',
  min: '',
  search: '',
  sort: 'newest',
  status: 'all',
  tag: '',
  to: '',
  type: 'all',
};

export const TYPE_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
] as const;

export const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'uncategorized', label: 'Uncategorized' },
  { value: 'excluded', label: 'Excluded' },
] as const;

export const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'biggest', label: 'Biggest' },
  { value: 'smallest', label: 'Smallest' },
] as const;

type Params = Record<string, string | string[] | undefined>;

/** The filters a link to the list may carry, named as on the web. */
export function filtersFromParams(params: Params): TransactionFilters {
  const text = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value) ?? '';
  };
  const account = params.account ?? [];
  return {
    ...NO_FILTERS,
    accountIds: Array.isArray(account) ? account : [account],
    category: text('category'),
    from: text('from'),
    search: text('search'),
    status: STATUS_OPTIONS.find(({ value }) => value === text('status'))?.value ?? 'all',
    tag: text('tag'),
    to: text('to'),
    type: TYPE_OPTIONS.find(({ value }) => value === text('type'))?.value ?? 'all',
  };
}

function amountLimit(typed: string) {
  const amount = parseAmount(typed);
  return amount === null ? null : String(Math.abs(amount));
}

export function toListQuery(filters: TransactionFilters): TransactionListQuery {
  const search = filters.search.trim();
  const min = amountLimit(filters.min);
  const max = amountLimit(filters.max);
  return {
    ...(search ? { search } : {}),
    ...(filters.accountIds.length > 0 ? { accountIds: filters.accountIds } : {}),
    ...(filters.category ? { categoryName: filters.category } : {}),
    ...(filters.tag ? { tagIds: filters.tag } : {}),
    ...(filters.type === 'all' ? {} : { transactionType: filters.type }),
    ...(filters.status === 'uncategorized' ? { uncategorizedOnly: 'true' } : {}),
    ...(filters.status === 'excluded' ? { excluded: 'true' } : {}),
    ...(filters.from ? { dateFrom: filters.from } : {}),
    ...(filters.to ? { dateTo: filters.to } : {}),
    ...(min ? { min } : {}),
    ...(max ? { max } : {}),
    ...(filters.sort === 'newest' ? {} : { sort: filters.sort }),
  };
}

/** Days only make sense as headings while the list is in date order. Searching ranks by match. */
export const isGroupedByDay = (query: TransactionListQuery) =>
  query.sort === 'oldest' || (!query.search && !query.sort);

export interface AppliedFilter {
  key: string;
  label: string;
  /** Takes only this one off. */
  remove: Partial<TransactionFilters>;
}

/** One entry for each thing narrowing or ordering the list, besides the search box. */
export function appliedFilters(
  filters: TransactionFilters,
  accounts: readonly FinanceOption[],
  tags: readonly FinanceOption[],
): AppliedFilter[] {
  const entry = (key: string, label: string | undefined, remove: AppliedFilter['remove']) =>
    label ? [{ key, label, remove }] : [];
  const optionLabel = (options: readonly { label: string; value: string }[], value: string) =>
    options.find((option) => option.value === value)?.label;
  const named = (options: readonly FinanceOption[], id: string, fallback: string) =>
    options.find((option) => option.id === id)?.name ?? fallback;
  const { accountIds, category, from, max, min, sort, status, tag, to, type } = filters;
  return [
    ...(sort === 'newest'
      ? []
      : entry('sort', optionLabel(SORT_OPTIONS, sort), { sort: 'newest' })),
    ...accountIds.flatMap((id) =>
      entry(`account-${id}`, named(accounts, id, 'Account'), {
        accountIds: accountIds.filter((other) => other !== id),
      }),
    ),
    ...entry('category', category, { category: '' }),
    ...entry('tag', tag && named(tags, tag, 'Tag'), { tag: '' }),
    ...(type === 'all' ? [] : entry('type', optionLabel(TYPE_OPTIONS, type), { type: 'all' })),
    ...(status === 'all'
      ? []
      : entry('status', optionLabel(STATUS_OPTIONS, status), { status: 'all' })),
    ...entry('from', from && `From ${formatShortDay(from)}`, { from: '' }),
    ...entry('to', to && `Until ${formatShortDay(to)}`, { to: '' }),
    ...entry('min', amountLimit(min) ? `Over ${amountLimit(min)}` : '', { min: '' }),
    ...entry('max', amountLimit(max) ? `Under ${amountLimit(max)}` : '', { max: '' }),
  ];
}
