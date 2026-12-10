import { useSearchParams } from 'react-router';

const TYPES = ['income', 'expense', 'transfer'] as const;
const STATUSES = ['uncategorized', 'excluded'] as const;
const SORTS = ['oldest', 'biggest', 'smallest'] as const;

/** What the URL says is narrowing a transactions list. An empty string means "not filtered". */
export type TransactionFilterValues = {
  search: string;
  accountIds: string[];
  category: string;
  tag: string;
  type: (typeof TYPES)[number] | '';
  status: (typeof STATUSES)[number] | '';
  /** `yyyy-MM-dd` */
  from: string;
  to: string;
  min: string;
  max: string;
  /** Newest first when empty. */
  sort: (typeof SORTS)[number] | '';
};

function oneOf<T extends string>(choices: readonly T[], value: string | null): T | '' {
  return choices.find((choice) => choice === value) ?? '';
}

function readFilters(params: URLSearchParams): TransactionFilterValues {
  const text = (key: string) => params.get(key) ?? '';
  return {
    search: text('search'),
    accountIds: params.getAll('account'),
    category: text('category'),
    tag: text('tag'),
    type: oneOf(TYPES, params.get('type')),
    status: oneOf(STATUSES, params.get('status')),
    from: text('from'),
    to: text('to'),
    min: text('min'),
    max: text('max'),
    sort: oneOf(SORTS, params.get('sort')),
  };
}

/** The same filters, as the list API wants them. */
export function toListQuery(values: TransactionFilterValues) {
  const search = values.search.trim();
  return {
    ...(search ? { search } : {}),
    ...(values.accountIds.length > 0 ? { accountIds: values.accountIds } : {}),
    ...(values.category ? { categoryName: values.category } : {}),
    ...(values.tag ? { tagIds: values.tag } : {}),
    ...(values.type ? { transactionType: values.type } : {}),
    ...(values.status === 'uncategorized' ? { uncategorizedOnly: 'true' as const } : {}),
    ...(values.status === 'excluded' ? { excluded: 'true' as const } : {}),
    ...(values.from ? { dateFrom: values.from } : {}),
    ...(values.to ? { dateTo: values.to } : {}),
    ...(values.min ? { min: values.min } : {}),
    ...(values.max ? { max: values.max } : {}),
    ...(values.sort ? { sort: values.sort } : {}),
  };
}

export type TransactionListQuery = ReturnType<typeof toListQuery>;

/** Keys the filter sheet's "Clear filters" empties. The search box and the order stay. */
const CLEARABLE = ['account', 'category', 'tag', 'type', 'status', 'from', 'to', 'min', 'max'];

/** A transactions list's filters, kept in the URL so links, refresh and the back button work. */
export function useTransactionFilters() {
  const [params, setParams] = useSearchParams();

  const write = (change: (next: URLSearchParams) => void) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        change(next);
        next.delete('transactionId');
        return next;
      },
      { replace: true, preventScrollReset: true },
    );

  return {
    values: readFilters(params),
    update: (patch: Partial<TransactionFilterValues>) =>
      write((next) => {
        for (const [key, value] of Object.entries(patch)) {
          const name = key === 'accountIds' ? 'account' : key;
          next.delete(name);
          for (const item of Array.isArray(value) ? value : [value]) {
            if (item) next.append(name, item);
          }
        }
      }),
    clear: () =>
      write((next) => {
        for (const key of CLEARABLE) next.delete(key);
      }),
  };
}
