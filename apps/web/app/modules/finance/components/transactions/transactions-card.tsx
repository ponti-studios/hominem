import type { AccountListOutput, TransactionListOutput } from '@hominem/rpc/finance';
import { useApiClient } from '@hominem/rpc/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';

import { List, ListHeader, OptionSheet, SectionCard } from '~/components/design';
import { TransactionFilters } from '~/modules/finance/components/finance/transaction-filters';
import {
  BulkActions,
  type BatchAction,
} from '~/modules/finance/components/transactions/bulk-actions';
import { categorySheetOptions } from '~/modules/finance/components/transactions/category-options';
import {
  FinanceTransactionHeader,
  type FinanceTransactionData,
} from '~/modules/finance/components/transactions/finance-transaction';
import type { CategoryChip } from '~/modules/finance/components/transactions/selection-actions';
import { TransactionDialog } from '~/modules/finance/components/transactions/transaction-dialog';
import { TransactionsList } from '~/modules/finance/components/transactions/transactions-list';
import {
  useFinanceAccounts,
  useFinanceTransactions,
} from '~/modules/finance/hooks/use-finance-data';
import {
  toListQuery,
  useTransactionFilters,
} from '~/modules/finance/hooks/use-transaction-filters';

type Props = {
  /** Pins the card to one account; the filters then leave the account out. */
  accountId?: string;
  /** Server-loaded rows for the unfiltered first page. */
  initialTransactions?: TransactionListOutput;
  initialAccounts?: AccountListOutput;
  /** The card's own heading. Leave it out where the page already says "Transactions". */
  title?: string;
  headerAction?: ReactNode;
  pageSize?: number;
  index?: number;
};

function normalizeMerchant(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/^(?:sq\s*\*|tst\s*\*)\s*/i, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The transactions list, everywhere it appears: search, filters, order, paging, opening a row,
 * changing its category and editing several at once. Filters live in the URL, and a
 * `?transactionId=` there opens that transaction.
 */
export function TransactionsCard({
  accountId,
  initialTransactions,
  initialAccounts,
  title,
  headerAction,
  pageSize = 25,
  index,
}: Props) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const focusedTransactionId = searchParams.get('transactionId') ?? '';
  const filters = useTransactionFilters();
  const query = toListQuery(
    accountId ? { ...filters.values, accountIds: [accountId] } : filters.values,
  );
  const queryKey = JSON.stringify(query);

  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkDialog, setBulkDialog] = useState<'merchant' | 'notes' | 'tags' | 'move' | null>(null);
  // Who the open category sheet will change: one row, or the whole selection. Null = closed.
  const [categoryTarget, setCategoryTarget] = useState<{
    ids: string[];
    current?: string;
  } | null>(null);
  // The row in the dialog. It stays after closing so the dialog can animate away.
  const [opened, setOpened] = useState<{
    transaction: FinanceTransactionData;
    open: boolean;
  } | null>(null);
  /** The `?transactionId=` already acted on, so closing it doesn't open it again. */
  const [handledId, setHandledId] = useState('');

  // A new set of filters starts at the first page with nothing ticked.
  const [lastQueryKey, setLastQueryKey] = useState(queryKey);
  if (queryKey !== lastQueryKey) {
    setLastQueryKey(queryKey);
    setPage(0);
    setSelected([]);
  }

  const { accountsMap } = useFinanceAccounts(
    initialAccounts ? { initialData: initialAccounts } : {},
  );
  const accounts = [...accountsMap.values()];
  const { transactions, isLoading, error, totalTransactions } = useFinanceTransactions({
    query,
    page,
    limit: pageSize,
    ...(initialTransactions ? { initialData: initialTransactions } : {}),
  });
  const options = useQuery({
    queryKey: ['finance', 'transactions', 'options'],
    queryFn: async () => {
      const response = await client.api.finance.transactions.options.$get();
      if (!response.ok) throw new Error('Unable to load transaction options.');
      return response.json();
    },
  });
  const rulebook = useQuery({
    queryKey: ['finance', 'rulings', 'current'],
    queryFn: async () => {
      const response = await client.api.finance.rulings.current.$get();
      if (!response.ok) throw new Error('Unable to load category suggestions.');
      return response.json();
    },
  });

  const categoryOptions = options.data?.categories ?? [];
  const categoryRows = categorySheetOptions(categoryOptions);
  const tagOptions = options.data?.tags ?? [];
  const merchantRuleMap = useMemo(() => {
    const result = new Map<string, string>();
    for (const rule of rulebook.data?.rulebook?.merchantRules ?? []) {
      result.set(normalizeMerchant(rule.merchant), rule.category);
    }
    return result;
  }, [rulebook.data]);
  const suggestionFor = (transaction: FinanceTransactionData) => {
    if (transaction.categoryName) return null;
    const merchant = normalizeMerchant(transaction.merchantName || transaction.description || '');
    return merchantRuleMap.get(merchant) ?? null;
  };

  const selectedIdSet = new Set(selected);
  const visibleIds = transactions.map(({ id }) => id);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIdSet.has(id));
  // One-tap categories for the bar: the rule-suggested one first (when every ticked
  // row agrees), then whatever is used most on this page.
  const categoryChips: CategoryChip[] = (() => {
    if (selected.length === 0) return [];
    const used = new Map<string, number>();
    for (const transaction of transactions) {
      if (transaction.categoryId) {
        used.set(transaction.categoryId, (used.get(transaction.categoryId) ?? 0) + 1);
      }
    }
    const suggestions = new Set(
      transactions.filter(({ id }) => selectedIdSet.has(id)).map(suggestionFor),
    );
    const [suggestion] = [...suggestions];
    const suggested =
      suggestions.size === 1 && suggestion
        ? categoryOptions.find((option) => option.name.toLowerCase() === suggestion.toLowerCase())
        : undefined;
    const popular = [...categoryOptions]
      .sort((a, b) => (used.get(b.id) ?? 0) - (used.get(a.id) ?? 0))
      .filter((option) => option.id !== suggested?.id);
    return [
      ...(suggested ? [{ id: suggested.id, name: suggested.name, suggested: true }] : []),
      ...popular.map(({ id, name }) => ({ id, name })),
    ].slice(0, 6);
  })();

  const batch = useMutation({
    mutationFn: async ({ ids, action }: { ids: string[]; action: BatchAction }) => {
      const response = await client.api.finance.transactions.batch.$post({ json: { ids, action } });
      if (!response.ok) throw new Error('Could not update these transactions. Try again.');
      return response.json();
    },
    onSuccess: (_result, { ids }) => {
      // Only drop the rows that were just changed: fixing one row from its own
      // category button shouldn't throw away a selection you're still building.
      setSelected((current) => current.filter((id) => !ids.includes(id)));
      setBulkDialog(null);
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
  });

  // Render-time open (no effect chain), once the linked row has loaded.
  if (focusedTransactionId && focusedTransactionId !== handledId) {
    const transaction = transactions.find(({ id }) => id === focusedTransactionId);
    if (transaction) {
      setHandledId(focusedTransactionId);
      setOpened({ transaction, open: true });
    }
  } else if (!focusedTransactionId && handledId) {
    setHandledId('');
  }

  const closeTransaction = () => {
    setOpened((current) => current && { ...current, open: false });
    if (!focusedTransactionId) return;
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('transactionId');
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  };

  const totalPages = Math.ceil(totalTransactions / pageSize);

  return (
    <div>
      <SectionCard {...(index === undefined ? {} : { index })}>
        {title ? (
          <ListHeader action={headerAction} count={totalTransactions} title={title} />
        ) : null}
        <TransactionFilters
          accounts={accounts}
          accountLocked={Boolean(accountId)}
          categories={categoryOptions}
          onChange={filters.update}
          onClear={filters.clear}
          tags={tagOptions}
          values={filters.values}
        />
        {options.error || rulebook.error ? (
          <p role="status" className="px-4 py-2 text-sm text-muted-foreground sm:px-5">
            Some category details are temporarily unavailable.
          </p>
        ) : null}
        {transactions.length > 0 ? (
          <FinanceTransactionHeader
            checked={allVisibleSelected}
            onSelect={() =>
              setSelected((current) =>
                allVisibleSelected
                  ? current.filter((id) => !visibleIds.includes(id))
                  : [...new Set([...current, ...visibleIds])],
              )
            }
          />
        ) : null}
        <TransactionsList
          loading={isLoading}
          error={error ? error.message : null}
          transactions={transactions}
          groupedByDay={!query.search && (!query.sort || query.sort === 'oldest')}
          selectedIds={selectedIdSet}
          suggestionFor={suggestionFor}
          onSelect={(id) =>
            setSelected((current) =>
              current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
            )
          }
          onOpen={(transaction) => setOpened({ transaction, open: true })}
          onPickCategory={(transaction) =>
            setCategoryTarget({
              ids: [transaction.id],
              current: transaction.categoryId ?? undefined,
            })
          }
        />
        {!title && !isLoading && !error ? (
          <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground sm:px-5">
            {totalTransactions} {totalTransactions === 1 ? 'transaction' : 'transactions'}
          </p>
        ) : null}
        {!isLoading && !error && totalPages > 1 ? (
          <List.Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} />
        ) : null}
      </SectionCard>

      {batch.error ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {batch.error.message}
        </p>
      ) : null}
      <BulkActions
        accounts={accounts}
        busy={batch.isPending}
        chips={categoryChips}
        dialog={bulkDialog}
        matching={totalTransactions}
        onBatch={(action) => batch.mutate({ ids: selected, action })}
        onDialogChange={setBulkDialog}
        onMoreCategories={() => setCategoryTarget({ ids: selected })}
        onSelectedChange={setSelected}
        query={query}
        selected={selected}
        tags={tagOptions}
      />
      {/* Room for the bottom bar so the last rows aren't stuck behind it. */}
      {selected.length > 0 ? <div aria-hidden className="h-28" /> : null}
      <OptionSheet
        open={categoryTarget !== null}
        onOpenChange={(open) => {
          if (!open) setCategoryTarget(null);
        }}
        title="Category"
        options={categoryRows}
        value={categoryTarget?.current}
        footer={
          <Link to="/finance/categories" className="text-sm font-medium text-primary">
            Edit categories
          </Link>
        }
        onChoose={(categoryId) => {
          if (!categoryTarget) return;
          batch.mutate({ ids: categoryTarget.ids, action: { action: 'category', categoryId } });
        }}
      />
      {opened ? (
        <TransactionDialog
          key={opened.transaction.id}
          accounts={accounts}
          categories={categoryRows}
          onClose={closeTransaction}
          open={opened.open}
          transaction={opened.transaction}
        />
      ) : null}
    </div>
  );
}
