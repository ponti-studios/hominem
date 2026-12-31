import type { AccountListOutput, TransactionListOutput } from '@hominem/rpc/finance';
import { queryKeys, useApiClient } from '@hominem/rpc/react';
import { List, ListHeader } from '@ponti-studios/ui/data-display';
import { OptionSheet } from '@ponti-studios/ui/forms';
import { SectionCard } from '@ponti-studios/ui/layout';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { Link, useSearchParams } from 'react-router';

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

type ApiClient = ReturnType<typeof useApiClient>;
type BulkDialog = 'merchant' | 'notes' | 'tags' | 'move' | null;
type CategoryTarget = { ids: string[]; current?: string };
type OpenedTransaction = { transaction: FinanceTransactionData; open: boolean };
type SheetRow = ReturnType<typeof categorySheetOptions>[number];
type TransactionFilterValues = ReturnType<typeof useTransactionFilters>['values'];
type TransactionListQuery = ReturnType<typeof toListQuery>;
type SearchParamsSetter = ReturnType<typeof useSearchParams>[1];
type QueryError = ReturnType<typeof useFinanceTransactions>['error'];

function normalizeMerchant(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/^(?:sq\s*\*|tst\s*\*)\s*/i, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchTransactionOptions(client: ApiClient) {
  const response = await client.api.finance.transactions.options.$get();
  if (!response.ok) throw new Error('Unable to load transaction options.');
  return response.json();
}

async function fetchRulingRulebook(client: ApiClient) {
  const response = await client.api.finance.rulings.current.$get();
  if (!response.ok) throw new Error('Unable to load category suggestions.');
  return response.json();
}

async function postBatchAction(client: ApiClient, ids: string[], action: BatchAction) {
  const response = await client.api.finance.transactions.batch.$post({ json: { ids, action } });
  if (!response.ok) throw new Error('Could not update these transactions. Try again.');
  return response.json();
}

type TransactionOptionsData = Awaited<ReturnType<typeof fetchTransactionOptions>>;
type FinanceRulebook = Awaited<ReturnType<typeof fetchRulingRulebook>>;
type CategoryOption = TransactionOptionsData['categories'][number];

function useTransactionOptions(client: ApiClient) {
  const options = useQuery({
    queryKey: queryKeys.finance.transactions.options,
    queryFn: () => fetchTransactionOptions(client),
  });
  const rulebook = useQuery({
    queryKey: queryKeys.finance.rulings.current,
    queryFn: () => fetchRulingRulebook(client),
  });
  return { options, rulebook };
}

function categoriesFrom(data: TransactionOptionsData | undefined) {
  return data?.categories ?? [];
}

function tagsFrom(data: TransactionOptionsData | undefined) {
  return data?.tags ?? [];
}

function buildMerchantRuleMap(data: FinanceRulebook | undefined) {
  const result = new Map<string, string>();
  for (const rule of data?.rulebook?.merchantRules ?? []) {
    result.set(normalizeMerchant(rule.merchant), rule.category);
  }
  return result;
}

function transactionSuggestion(
  transaction: FinanceTransactionData,
  merchantRuleMap: Map<string, string>,
) {
  if (transaction.categoryName) return null;
  const merchant = normalizeMerchant(transaction.merchantName || transaction.description || '');
  return merchantRuleMap.get(merchant) ?? null;
}

function buildCategoryChips({
  selected,
  selectedIdSet,
  transactions,
  categoryOptions,
  merchantRuleMap,
}: {
  selected: string[];
  selectedIdSet: Set<string>;
  transactions: FinanceTransactionData[];
  categoryOptions: CategoryOption[];
  merchantRuleMap: Map<string, string>;
}): CategoryChip[] {
  if (selected.length === 0) return [];
  // One-tap categories for the bar: the rule-suggested one first (when every ticked
  // row agrees), then whatever is used most on this page.
  const used = new Map<string, number>();
  for (const transaction of transactions) {
    if (transaction.categoryId) {
      used.set(transaction.categoryId, (used.get(transaction.categoryId) ?? 0) + 1);
    }
  }
  const suggestions = new Set(
    transactions
      .filter(({ id }) => selectedIdSet.has(id))
      .map((transaction) => transactionSuggestion(transaction, merchantRuleMap)),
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
}

function accountsInit(initialAccounts: AccountListOutput | undefined) {
  return initialAccounts ? { initialData: initialAccounts } : {};
}

function transactionsQueryOptions(
  query: TransactionListQuery,
  page: number,
  limit: number,
  initialTransactions: TransactionListOutput | undefined,
) {
  return {
    query,
    page,
    limit,
    ...(initialTransactions ? { initialData: initialTransactions } : {}),
  };
}

function buildListQuery(values: TransactionFilterValues, accountId: string | undefined) {
  return toListQuery(accountId ? { ...values, accountIds: [accountId] } : values);
}

function focusedTransactionIdFrom(searchParams: URLSearchParams) {
  return searchParams.get('transactionId') ?? '';
}

function queryErrorMessage(error: QueryError) {
  return error ? error.message : null;
}

function areAllVisibleSelected(visibleIds: string[], selectedIdSet: Set<string>) {
  return visibleIds.length > 0 && visibleIds.every((id) => selectedIdSet.has(id));
}

function groupedByDayFor(query: TransactionListQuery) {
  return !query.search && (!query.sort || query.sort === 'oldest');
}

function sectionIndexProps(index: number | undefined) {
  return index === undefined ? {} : { index };
}

function toggleVisibleSelection(
  current: string[],
  allVisibleSelected: boolean,
  visibleIds: string[],
  visibleIdSet: Set<string>,
) {
  return allVisibleSelected
    ? current.filter((id) => !visibleIdSet.has(id))
    : [...new Set([...current, ...visibleIds])];
}

function toggleSelectedId(current: string[], id: string) {
  return current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
}

function categoryTargetFor(transaction: FinanceTransactionData): CategoryTarget {
  return { ids: [transaction.id], current: transaction.categoryId ?? undefined };
}

function chooseCategoryForTarget(
  categoryId: string,
  target: CategoryTarget | null,
  mutate: (variables: { ids: string[]; action: BatchAction }) => void,
) {
  if (!target) return;
  mutate({ ids: target.ids, action: { action: 'category', categoryId } });
}

function useResettablePaging(queryKey: string) {
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  // A new set of filters starts at the first page with nothing ticked.
  const [lastQueryKey, setLastQueryKey] = useState(queryKey);
  if (queryKey !== lastQueryKey) {
    setLastQueryKey(queryKey);
    setPage(0);
    setSelected([]);
  }
  return { page, setPage, selected, setSelected };
}

function useFocusedTransaction({
  focusedTransactionId,
  transactions,
  handledId,
  setHandledId,
  setOpened,
}: {
  focusedTransactionId: string;
  transactions: FinanceTransactionData[];
  handledId: string;
  setHandledId: Dispatch<SetStateAction<string>>;
  setOpened: Dispatch<SetStateAction<OpenedTransaction | null>>;
}) {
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
}

function closeOpenedTransaction({
  focusedTransactionId,
  setOpened,
  setSearchParams,
}: {
  focusedTransactionId: string;
  setOpened: Dispatch<SetStateAction<OpenedTransaction | null>>;
  setSearchParams: SearchParamsSetter;
}) {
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
}

function TransactionsTitleHeader({
  title,
  headerAction,
  totalTransactions,
}: {
  title: string | undefined;
  headerAction: ReactNode;
  totalTransactions: number;
}) {
  if (!title) return null;
  return <ListHeader action={headerAction} count={totalTransactions} title={title} />;
}

function CategoryDetailsNotice({
  optionsError,
  rulebookError,
}: {
  optionsError: unknown;
  rulebookError: unknown;
}) {
  if (!optionsError && !rulebookError) return null;
  return (
    <p role="status" className="px-4 py-2 text-sm text-muted-foreground sm:px-5">
      Some category details are temporarily unavailable.
    </p>
  );
}

function SelectAllTransactionsHeader({
  count,
  allVisibleSelected,
  onSelect,
}: {
  count: number;
  allVisibleSelected: boolean;
  onSelect: () => void;
}) {
  if (count === 0) return null;
  return <FinanceTransactionHeader checked={allVisibleSelected} onSelect={onSelect} />;
}

function TransactionsFooter({
  title,
  isLoading,
  error,
  totalTransactions,
  totalPages,
  page,
  onPageChange,
}: {
  title: string | undefined;
  isLoading: boolean;
  error: QueryError;
  totalTransactions: number;
  totalPages: number;
  page: number;
  onPageChange: (page: number) => void;
}) {
  const showCount = !title && !isLoading && !error;
  const showPagination = !isLoading && !error && totalPages > 1;
  return (
    <>
      {showCount ? (
        <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground sm:px-5">
          {totalTransactions} {totalTransactions === 1 ? 'transaction' : 'transactions'}
        </p>
      ) : null}
      {showPagination ? (
        <List.Pagination currentPage={page} totalPages={totalPages} onPageChange={onPageChange} />
      ) : null}
    </>
  );
}

function BatchError({ error }: { error: { message: string } | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="mt-2 text-sm text-destructive">
      {error.message}
    </p>
  );
}

function SelectionSpacer({ count }: { count: number }) {
  if (count === 0) return null;
  // Room for the bottom bar so the last rows aren't stuck behind it.
  return <div aria-hidden className="h-28" />;
}

function CategorySelectionSheet({
  target,
  rows,
  onClose,
  onChoose,
}: {
  target: CategoryTarget | null;
  rows: SheetRow[];
  onClose: () => void;
  onChoose: (categoryId: string) => void;
}) {
  return (
    <OptionSheet
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="Category"
      options={rows}
      value={target?.current}
      footer={
        <Link to="/finance/categories" className="text-sm font-medium text-primary">
          Edit categories
        </Link>
      }
      onChoose={onChoose}
    />
  );
}

function OpenedTransactionDialog({
  opened,
  accounts,
  categories,
  onClose,
}: {
  opened: OpenedTransaction | null;
  accounts: ReturnType<typeof useFinanceAccounts>['accountsMap'] extends Map<string, infer Account>
    ? Account[]
    : never;
  categories: SheetRow[];
  onClose: () => void;
}) {
  if (!opened) return null;
  return (
    <TransactionDialog
      key={opened.transaction.id}
      accounts={accounts}
      categories={categories}
      onClose={onClose}
      open={opened.open}
      transaction={opened.transaction}
    />
  );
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
  const focusedTransactionId = focusedTransactionIdFrom(searchParams);
  const filters = useTransactionFilters();
  const query = buildListQuery(filters.values, accountId);
  const queryKey = JSON.stringify(query);

  const { page, setPage, selected, setSelected } = useResettablePaging(queryKey);
  const [bulkDialog, setBulkDialog] = useState<BulkDialog>(null);
  // Who the open category sheet will change: one row, or the whole selection. Null = closed.
  const [categoryTarget, setCategoryTarget] = useState<CategoryTarget | null>(null);
  // The row in the dialog. It stays after closing so the dialog can animate away.
  const [opened, setOpened] = useState<OpenedTransaction | null>(null);
  /** The `?transactionId=` already acted on, so closing it doesn't open it again. */
  const [handledId, setHandledId] = useState('');

  const { accountsMap } = useFinanceAccounts(accountsInit(initialAccounts));
  const accounts = [...accountsMap.values()];
  const { transactions, isLoading, error, totalTransactions } = useFinanceTransactions(
    transactionsQueryOptions(query, page, pageSize, initialTransactions),
  );
  const { options, rulebook } = useTransactionOptions(client);

  const categoryOptions = categoriesFrom(options.data);
  const categoryRows = categorySheetOptions(categoryOptions);
  const tagOptions = tagsFrom(options.data);
  const merchantRuleMap = useMemo(() => buildMerchantRuleMap(rulebook.data), [rulebook.data]);

  const selectedIdSet = new Set(selected);
  const visibleIds = transactions.map(({ id }) => id);
  const visibleIdSet = new Set(visibleIds);
  const allVisibleSelected = areAllVisibleSelected(visibleIds, selectedIdSet);
  const categoryChips = buildCategoryChips({
    selected,
    selectedIdSet,
    transactions,
    categoryOptions,
    merchantRuleMap,
  });

  const batch = useMutation({
    mutationFn: ({ ids, action }: { ids: string[]; action: BatchAction }) =>
      postBatchAction(client, ids, action),
    onSuccess: (_result, { ids }) => {
      // Only drop the rows that were just changed: fixing one row from its own
      // category button shouldn't throw away a selection you're still building.
      const changedIds = new Set(ids);
      setSelected((current) => current.filter((id) => !changedIds.has(id)));
      setBulkDialog(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.finance.all });
    },
  });

  useFocusedTransaction({
    focusedTransactionId,
    transactions,
    handledId,
    setHandledId,
    setOpened,
  });

  const closeTransaction = () =>
    closeOpenedTransaction({ focusedTransactionId, setOpened, setSearchParams });

  const totalPages = Math.ceil(totalTransactions / pageSize);

  return (
    <div>
      <SectionCard {...sectionIndexProps(index)}>
        <TransactionsTitleHeader
          title={title}
          headerAction={headerAction}
          totalTransactions={totalTransactions}
        />
        <TransactionFilters
          accounts={accounts}
          accountLocked={Boolean(accountId)}
          categories={categoryOptions}
          onChange={filters.update}
          onClear={filters.clear}
          tags={tagOptions}
          values={filters.values}
        />
        <CategoryDetailsNotice optionsError={options.error} rulebookError={rulebook.error} />
        <SelectAllTransactionsHeader
          count={transactions.length}
          allVisibleSelected={allVisibleSelected}
          onSelect={() =>
            setSelected((current) =>
              toggleVisibleSelection(current, allVisibleSelected, visibleIds, visibleIdSet),
            )
          }
        />
        <TransactionsList
          loading={isLoading}
          error={queryErrorMessage(error)}
          transactions={transactions}
          groupedByDay={groupedByDayFor(query)}
          selectedIds={selectedIdSet}
          suggestionFor={(transaction) => transactionSuggestion(transaction, merchantRuleMap)}
          onSelect={(id) => setSelected((current) => toggleSelectedId(current, id))}
          onOpen={(transaction) => setOpened({ transaction, open: true })}
          onPickCategory={(transaction) => setCategoryTarget(categoryTargetFor(transaction))}
        />
        <TransactionsFooter
          title={title}
          isLoading={isLoading}
          error={error}
          totalTransactions={totalTransactions}
          totalPages={totalPages}
          page={page}
          onPageChange={setPage}
        />
      </SectionCard>

      <BatchError error={batch.error} />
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
      <SelectionSpacer count={selected.length} />
      <CategorySelectionSheet
        target={categoryTarget}
        rows={categoryRows}
        onClose={() => setCategoryTarget(null)}
        onChoose={(categoryId) => chooseCategoryForTarget(categoryId, categoryTarget, batch.mutate)}
      />
      <OpenedTransactionDialog
        opened={opened}
        accounts={accounts}
        categories={categoryRows}
        onClose={closeTransaction}
      />
    </div>
  );
}
