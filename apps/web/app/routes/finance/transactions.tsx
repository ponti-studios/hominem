import { useApiClient } from '@hominem/rpc/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Ellipsis } from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import {
  CurrencyField,
  List,
  OptionSheet,
  PageHeader,
  SectionCard,
  SelectField,
  SelectionBar,
  SheetSelectField,
  TextAreaInput,
  TextInput,
} from '~/components/design';
import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { DayHeading } from '~/modules/finance/components/transactions/day-heading';
import {
  FinanceTransaction,
  FinanceTransactionHeader,
  type FinanceTransactionData,
} from '~/modules/finance/components/transactions/finance-transaction';
import {
  SelectionActions,
  selectionIconButtonClass,
  type CategoryChip,
} from '~/modules/finance/components/transactions/selection-actions';
import { useFinanceAccounts } from '~/modules/finance/hooks/use-finance-data';

// Every row animates in, but the stagger stops here (24ms a step): row 50 shouldn't
// wait over a second, so later rows arrive together with this one.
const ENTRANCE_STAGGER_ROWS = 12;

type StatusFilter = 'all' | 'uncategorized' | 'excluded' | 'queued';
type TransactionTypeFilter = '' | 'income' | 'expense' | 'transfer';
type BatchAction =
  | { action: 'category'; categoryId: string; tagIds?: string[] }
  | { action: 'tags'; tagIds: string[] }
  | { action: 'merchant' | 'notes'; value: string | null }
  | { action: 'exclude' | 'restore' | 'delete' }
  | { action: 'move'; accountId: string };

function toStatusFilter(value: string): StatusFilter {
  return value === 'uncategorized' || value === 'excluded' || value === 'queued' ? value : 'all';
}

function toTransactionTypeFilter(value: string): TransactionTypeFilter {
  return value === 'income' || value === 'expense' || value === 'transfer' ? value : '';
}

function normalizeMerchant(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/^(?:sq\s*\*|tst\s*\*)\s*/i, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function FinanceTransactionsPage() {
  const reduceMotion = useReducedMotion();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get('search') ?? '';
  const accountId = searchParams.get('account') ?? '';
  const categoryName = searchParams.get('category') ?? '';
  const tagId = searchParams.get('tag') ?? '';
  const transactionType = toTransactionTypeFilter(searchParams.get('type') ?? '');
  const dateFrom = searchParams.get('from') ?? '';
  const dateTo = searchParams.get('to') ?? '';
  const amountMin = searchParams.get('min') ?? '';
  const amountMax = searchParams.get('max') ?? '';
  const status = toStatusFilter(searchParams.get('status') ?? 'all');
  const focusedTransactionId = searchParams.get('transactionId') ?? '';
  const [cursor, setCursor] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [activeTransaction, setActiveTransaction] = useState<FinanceTransactionData | null>(null);
  const [dismissedTransactionId, setDismissedTransactionId] = useState('');
  // Who the open category sheet will change: one row, or the whole selection. Null = closed.
  const [categoryTarget, setCategoryTarget] = useState<{
    ids: string[];
    current?: string;
  } | null>(null);
  const [tagChoice, setTagChoice] = useState('');
  const [bulkDialog, setBulkDialog] = useState<'merchant' | 'notes' | 'tags' | 'move' | null>(null);
  const [bulkValue, setBulkValue] = useState('');
  const [drawerCategoryId, setDrawerCategoryId] = useState('');
  const [drawerMerchant, setDrawerMerchant] = useState('');
  const [drawerDescription, setDrawerDescription] = useState('');
  const [drawerAmount, setDrawerAmount] = useState('');
  const [drawerDate, setDrawerDate] = useState('');
  const [drawerNotes, setDrawerNotes] = useState('');
  const [drawerAccountId, setDrawerAccountId] = useState('');
  const [selectAllError, setSelectAllError] = useState('');

  const filters = {
    search,
    accountId,
    categoryName,
    tagId,
    transactionType,
    dateFrom,
    dateTo,
    amountMin,
    amountMax,
    status,
  };
  const filterKey = searchParams.toString();
  const queue = useQuery({
    queryKey: ['finance', 'rulings', 'queue'],
    queryFn: async () => {
      const response = await client.api.finance.rulings.queue.$get();
      if (!response.ok) throw new Error('Unable to load queued decisions.');
      return response.json();
    },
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
  const { accountsMap } = useFinanceAccounts();
  const accounts = useMemo(() => [...(accountsMap?.values() ?? [])], [accountsMap]);
  const queuedById = useMemo(() => {
    const result = new Map<string, string>();
    for (const verdict of queue.data?.verdicts ?? []) {
      for (const row of verdict.rows) result.set(row.id, verdict.status);
    }
    return result;
  }, [queue.data]);
  const queuedIds = useMemo(
    () => [...queuedById.entries()].filter(([, value]) => value === 'queued').map(([id]) => id),
    [queuedById],
  );
  const transactionQuery = useQuery({
    queryKey: [
      'finance',
      'transactions',
      'ledger',
      filters,
      cursor,
      focusedTransactionId,
      status === 'queued' ? queuedIds : [],
    ],
    queryFn: async () => {
      const response = await client.api.finance.transactions.list.$get({
        query: {
          limit: '50',
          ...(cursor ? { cursor } : {}),
          ...(search.trim() ? { search: search.trim() } : {}),
          ...(accountId ? { account: accountId } : {}),
          ...(categoryName ? { categoryName } : {}),
          ...(tagId ? { tagIds: tagId } : {}),
          ...(transactionType ? { transactionType } : {}),
          ...(dateFrom ? { dateFrom } : {}),
          ...(dateTo ? { dateTo } : {}),
          ...(amountMin ? { min: amountMin } : {}),
          ...(amountMax ? { max: amountMax } : {}),
          ...(status === 'uncategorized' ? { uncategorizedOnly: 'true' as const } : {}),
          ...(status === 'excluded' ? { excluded: 'true' as const } : {}),
          ...(status === 'queued' && queuedIds.length ? { transactionIds: queuedIds } : {}),
        },
      });
      if (!response.ok) throw new Error('Unable to load transactions.');
      return response.json();
    },
    enabled: focusedTransactionId.length > 0 || status !== 'queued' || queuedIds.length > 0,
  });
  // Memoized: a fresh [] here would re-run the focus effect every render.
  const transactions = useMemo(() => transactionQuery.data?.data ?? [], [transactionQuery.data]);
  const visibleIds = useMemo(() => transactions.map(({ id }) => id), [transactions]);
  const visibleIdSet = useMemo(() => new Set(visibleIds), [visibleIds]);
  const selectedIdSet = useMemo(() => new Set(selected), [selected]);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIdSet.has(id));
  const categoryOptions = options.data?.categories ?? [];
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
  const selectedTransactions = transactions.filter((transaction) =>
    selectedIdSet.has(transaction.id),
  );
  // What the ticked rows add up to, but only when that's honest: every one is on
  // screen and they share a currency. Excluded rows don't count, same as elsewhere.
  const selectionTotal = (() => {
    if (selected.length === 0 || selectedTransactions.length !== selected.length) return null;
    const counted = selectedTransactions.filter((transaction) => !transaction.excluded);
    const currencies = new Set(counted.map((transaction) => transaction.currencyCode));
    const [currency] = [...currencies];
    if (counted.length === 0 || currencies.size !== 1 || !currency) return null;
    try {
      return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency,
        signDisplay: 'exceptZero',
      }).format(counted.reduce((sum, transaction) => sum + Number(transaction.amount), 0));
    } catch {
      return null;
    }
  })();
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
    const suggestions = new Set(selectedTransactions.map(suggestionFor));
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
  const closeTransaction = useCallback(() => {
    setActiveTransaction(null);
    if (!focusedTransactionId) return;
    setDismissedTransactionId(focusedTransactionId);
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete('transactionId');
        return next;
      },
      { replace: true },
    );
  }, [focusedTransactionId, setSearchParams]);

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
  const linkTransfers = useMutation({
    mutationFn: async (ids: string[]) => {
      const response = await client.api.finance.transactions.transfer.pair.$post({ json: { ids } });
      if (!response.ok) throw new Error('Could not link these transactions as a transfer.');
      return response.json();
    },
    onSuccess: () => {
      setSelected([]);
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
  });
  const unlinkTransfer = useMutation({
    mutationFn: async (id: string) => {
      const response = await client.api.finance.transactions.transfer.unlink.$post({
        json: { id },
      });
      if (!response.ok) throw new Error('Could not unlink this transfer.');
      return response.json();
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['finance'] }),
  });
  const saveTransaction = useMutation({
    mutationFn: async () => {
      if (!activeTransaction) return;
      const response = await client.api.finance.transactions.update.$post({
        json: {
          id: activeTransaction.id,
          data: {
            merchantName: drawerMerchant || null,
            description: drawerDescription || null,
            amount: Number(drawerAmount),
            date: drawerDate,
            notes: drawerNotes || null,
            accountId: drawerAccountId,
          },
        },
      });
      if (!response.ok) throw new Error('Could not save this transaction.');
      if (drawerCategoryId && drawerCategoryId !== activeTransaction.categoryId) {
        const categorized = await client.api.finance.transactions.batch.$post({
          json: {
            ids: [activeTransaction.id],
            action: { action: 'category', categoryId: drawerCategoryId },
          },
        });
        if (!categorized.ok)
          throw new Error('Transaction saved, but its category could not be changed.');
      }
    },
    onSuccess: () => {
      closeTransaction();
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    },
  });

  const selectAllResults = async () => {
    setSelectAllError('');
    const ids: string[] = [];
    let nextCursor: string | undefined;
    try {
      do {
        const response = await client.api.finance.transactions.list.$get({
          query: {
            limit: '50',
            ...(nextCursor ? { cursor: nextCursor } : {}),
            ...(search.trim() ? { search: search.trim() } : {}),
            ...(accountId ? { account: accountId } : {}),
            ...(categoryName ? { categoryName } : {}),
            ...(tagId ? { tagIds: tagId } : {}),
            ...(transactionType ? { transactionType } : {}),
            ...(dateFrom ? { dateFrom } : {}),
            ...(dateTo ? { dateTo } : {}),
            ...(amountMin ? { min: amountMin } : {}),
            ...(amountMax ? { max: amountMax } : {}),
            ...(status === 'uncategorized' ? { uncategorizedOnly: 'true' as const } : {}),
            ...(status === 'excluded' ? { excluded: 'true' as const } : {}),
            ...(status === 'queued' && queuedIds.length ? { transactionIds: queuedIds } : {}),
          },
        });
        if (!response.ok) throw new Error('Could not select all matching transactions.');
        const page = await response.json();
        ids.push(...page.data.map(({ id }) => id));
        if (ids.length > 5000) throw new Error('Select fewer than 5,000 transactions at once.');
        nextCursor = page.nextCursor ?? undefined;
      } while (nextCursor);
      setSelected(ids);
    } catch (error) {
      setSelectAllError(error instanceof Error ? error.message : 'Could not select all results.');
    }
  };

  const openTransaction = useCallback((transaction: FinanceTransactionData) => {
    setActiveTransaction(transaction);
    setDrawerCategoryId(transaction.categoryId ?? '');
    setDrawerMerchant(transaction.merchantName ?? '');
    setDrawerDescription(transaction.description ?? '');
    setDrawerAmount(String(transaction.amount));
    setDrawerDate(transaction.postedOn.slice(0, 10));
    setDrawerNotes(transaction.notes ?? '');
    setDrawerAccountId(transaction.accountId);
  }, []);
  useEffect(() => {
    setCursor('');
    setSelected([]);
  }, [filterKey]);

  const [lastFocusedId, setLastFocusedId] = useState(focusedTransactionId);
  if (focusedTransactionId !== lastFocusedId) {
    // Render-time reset (no effect chain): a new focused id re-derives
    // the dismissal state for it.
    setLastFocusedId(focusedTransactionId);
    if (!focusedTransactionId) setDismissedTransactionId('');
  }

  useEffect(() => {
    if (!focusedTransactionId || dismissedTransactionId === focusedTransactionId) return;
    const transaction = transactions.find(({ id }) => id === focusedTransactionId);
    if (transaction && activeTransaction?.id !== transaction.id) openTransaction(transaction);
  }, [
    activeTransaction?.id,
    dismissedTransactionId,
    focusedTransactionId,
    openTransaction,
    transactions,
  ]);

  const openBulkDialog = (action: 'merchant' | 'notes' | 'tags' | 'move') => {
    setBulkValue('');
    if (action === 'tags') setTagChoice('');
    setBulkDialog(action);
  };

  return (
    <m.div
      animate={{ opacity: 1, transform: 'translateY(0px)' }}
      data-slot="finance-transactions-page"
      initial={{
        opacity: 0,
        transform: reduceMotion ? 'none' : 'translateY(12px)',
      }}
      transition={{
        duration: reduceMotion ? 0.08 : 0.24,
        ease: [0.23, 1, 0.32, 1],
      }}
    >
      <PageHeader
        eyebrow="Finance"
        title="Transactions"
        description={
          <>
            Press{' '}
            <kbd className="rounded border border-border px-1.5 py-0.5 font-mono text-xs">⌘K</kbd>{' '}
            to search or filter.
          </>
        }
      />

      <SelectionBar open={selected.length > 0} label="Selected transactions">
        <SelectionActions
          count={selected.length}
          total={selectionTotal}
          selectAllCount={
            transactions.length > 0 && selected.length < (transactionQuery.data?.filteredCount ?? 0)
              ? (transactionQuery.data?.filteredCount ?? selected.length)
              : null
          }
          onSelectAll={selectAllResults}
          onClear={() => setSelected([])}
          chips={categoryChips}
          onPickCategory={(categoryId) =>
            batch.mutate({ ids: selected, action: { action: 'category', categoryId } })
          }
          onMoreCategories={() => setCategoryTarget({ ids: selected })}
          busy={batch.isPending}
          menu={
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="More actions"
                  className={selectionIconButtonClass}
                >
                  <Ellipsis aria-hidden className="size-5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>Selected transactions</DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => openBulkDialog('tags')}>
                  Edit tags…
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => openBulkDialog('merchant')}>
                  Change merchant…
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => openBulkDialog('notes')}>
                  Edit notes…
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => openBulkDialog('move')}>
                  Move to account…
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => batch.mutate({ ids: selected, action: { action: 'exclude' } })}
                >
                  Exclude
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => batch.mutate({ ids: selected, action: { action: 'restore' } })}
                >
                  Restore
                </DropdownMenuItem>
                {selected.length === 2 && (
                  <DropdownMenuItem onSelect={() => linkTransfers.mutate(selected)}>
                    <ArrowLeftRight aria-hidden /> Link transfer
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() =>
                    window.confirm(
                      `Delete ${selected.length} transactions? This cannot be undone.`,
                    ) && batch.mutate({ ids: selected, action: { action: 'delete' } })
                  }
                >
                  Delete transactions…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          }
        />
      </SelectionBar>

      {options.error || queue.error || rulebook.error ? (
        <p role="status" className="mt-3 text-sm text-muted-foreground">
          Some category or queue details are temporarily unavailable.
        </p>
      ) : null}

      {/* The same raised card Overview puts its transactions in. */}
      <SectionCard className="mt-3">
        {transactions.length > 0 && (
          <div>
            <FinanceTransactionHeader
              checked={allVisibleSelected}
              onSelect={() =>
                setSelected((current) =>
                  allVisibleSelected
                    ? current.filter((id) => !visibleIdSet.has(id))
                    : [...new Set([...current, ...visibleIds])],
                )
              }
            />
          </div>
        )}
        <List.Items ariaLabel="Transactions" className="border-t border-border">
          {transactionQuery.isLoading ? (
            <li className="py-10 text-center text-sm text-muted-foreground">
              Loading transactions…
            </li>
          ) : null}
          {transactionQuery.error ? (
            <li role="alert" className="py-8 text-center text-sm text-destructive">
              {transactionQuery.error.message}
            </li>
          ) : null}
          {!transactionQuery.isLoading && !transactionQuery.error && transactions.length === 0 ? (
            <li className="py-12 text-center text-sm text-muted-foreground">
              No transactions match these filters.
            </li>
          ) : null}
          {transactions.map((transaction, index) => (
            <Fragment key={transaction.id}>
              {transaction.postedOn.slice(0, 10) !==
              transactions[index - 1]?.postedOn.slice(0, 10) ? (
                <DayHeading date={transaction.postedOn.slice(0, 10)} />
              ) : null}
              <FinanceTransaction
                transaction={transaction}
                entranceIndex={Math.min(index, ENTRANCE_STAGGER_ROWS)}
                selected={selectedIdSet.has(transaction.id)}
                suggestion={suggestionFor(transaction)}
                queued={queuedById.get(transaction.id) === 'queued'}
                onSelect={() =>
                  setSelected((current) =>
                    selectedIdSet.has(transaction.id)
                      ? current.filter((id) => id !== transaction.id)
                      : [...current, transaction.id],
                  )
                }
                onOpen={() => openTransaction(transaction)}
                onPickCategory={() =>
                  setCategoryTarget({
                    ids: [transaction.id],
                    current: transaction.categoryId ?? undefined,
                  })
                }
              />
            </Fragment>
          ))}
        </List.Items>
        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm text-muted-foreground sm:px-5">
          <span>{transactionQuery.data?.filteredCount ?? 0} transactions</span>
          <Button
            variant="outline"
            size="sm"
            disabled={!transactionQuery.data?.nextCursor || transactionQuery.isFetching}
            onClick={() => setCursor(transactionQuery.data?.nextCursor ?? '')}
          >
            Load more
          </Button>
        </div>
      </SectionCard>
      {/* Room for the bottom bar so the last rows aren't stuck behind it. */}
      {selected.length > 0 ? <div aria-hidden className="h-28" /> : null}
      <OptionSheet
        open={categoryTarget !== null}
        onOpenChange={(open) => {
          if (!open) setCategoryTarget(null);
        }}
        title="Category"
        options={categoryOptions.map(({ id, name }) => ({ value: id, label: name }))}
        value={categoryTarget?.current}
        onChoose={(categoryId) => {
          if (!categoryTarget) return;
          batch.mutate({
            ids: categoryTarget.ids,
            action: { action: 'category', categoryId },
          });
        }}
      />
      {selectAllError ? (
        <p role="alert" className="text-sm text-destructive">
          {selectAllError}
        </p>
      ) : null}
      {batch.error ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {batch.error.message}
        </p>
      ) : null}
      {linkTransfers.error ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {linkTransfers.error.message}
        </p>
      ) : null}

      <Dialog
        open={Boolean(activeTransaction)}
        onOpenChange={(open) => !open && closeTransaction()}
      >
        <DialogContent
          aria-label="Transaction details"
          className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-y-auto rounded-2xl border border-border/70 bg-popover/75 p-6 shadow-2xl backdrop-blur-2xl sm:max-w-2xl"
        >
          {activeTransaction && (
            <div className="grid gap-4 sm:grid-cols-2">
              <TextInput
                label="Merchant"
                name="merchant"
                value={drawerMerchant}
                onChange={(event) => setDrawerMerchant(event.target.value)}
              />
              <TextInput
                label="Description"
                name="description"
                value={drawerDescription}
                onChange={(event) => setDrawerDescription(event.target.value)}
              />
              <CurrencyField
                label="Amount"
                name="amount"
                currency={activeTransaction.currencyCode}
                step="0.01"
                value={drawerAmount}
                onChange={(event) => setDrawerAmount(event.target.value)}
              />
              <TextInput
                label="Date"
                name="posted-on"
                type="date"
                value={drawerDate}
                onChange={(event) => setDrawerDate(event.target.value)}
              />
              <SelectField
                label="Account"
                name="drawer-account"
                value={drawerAccountId}
                onChange={setDrawerAccountId}
                options={accounts.map((account) => ({ value: account.id, label: account.name }))}
              />
              <SheetSelectField
                label="Category"
                name="drawer-category"
                value={drawerCategoryId}
                onChange={setDrawerCategoryId}
                placeholder="Uncategorized"
                clearLabel="Uncategorized"
                options={categoryOptions.map(({ id, name }) => ({ value: id, label: name }))}
              />
              <TextAreaInput
                label="Notes"
                name="notes"
                rows={3}
                value={drawerNotes}
                onChange={(event) => setDrawerNotes(event.target.value)}
                className="sm:col-span-2"
              />
              {activeTransaction.counterpartId && (
                <div className="flex items-center gap-2 sm:col-span-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => unlinkTransfer.mutate(activeTransaction.id)}
                  >
                    Unlink transfer
                  </Button>
                </div>
              )}
            </div>
          )}
          {saveTransaction.error ? (
            <p role="alert" className="text-sm text-destructive">
              {saveTransaction.error.message}
            </p>
          ) : null}
          <DialogFooter className="mt-auto">
            <Button variant="outline" onClick={closeTransaction}>
              Cancel
            </Button>
            <Button disabled={saveTransaction.isPending} onClick={() => saveTransaction.mutate()}>
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={bulkDialog !== null} onOpenChange={(open) => !open && setBulkDialog(null)}>
        <DialogContent className="rounded-sm">
          <DialogHeader>
            <DialogTitle>
              {bulkDialog === 'merchant'
                ? 'Change merchant'
                : bulkDialog === 'notes'
                  ? 'Edit notes'
                  : bulkDialog === 'tags'
                    ? 'Edit tags'
                    : 'Move to account'}
            </DialogTitle>
          </DialogHeader>
          {bulkDialog === 'tags' ? (
            <SelectField
              label="Tag"
              name="bulk-tags"
              value={tagChoice}
              onChange={setTagChoice}
              placeholder="Choose a tag"
              options={tagOptions.map(({ id, name }) => ({ value: id, label: name }))}
            />
          ) : bulkDialog === 'move' ? (
            <SelectField
              label="Account"
              name="bulk-account"
              value={bulkValue}
              onChange={setBulkValue}
              placeholder="Choose an account"
              options={accounts.map(({ id, name }) => ({ value: id, label: name }))}
            />
          ) : bulkDialog === 'notes' ? (
            <TextAreaInput
              label="Notes"
              name="bulk-notes"
              rows={3}
              value={bulkValue}
              onChange={(event) => setBulkValue(event.target.value)}
            />
          ) : (
            <TextInput
              label="Merchant name"
              name="bulk-merchant"
              value={bulkValue}
              onChange={(event) => setBulkValue(event.target.value)}
            />
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkDialog(null)}>
              Cancel
            </Button>
            <Button
              disabled={
                (bulkDialog === 'tags' && !tagChoice) || (bulkDialog === 'move' && !bulkValue)
              }
              onClick={() => {
                if (bulkDialog === 'tags')
                  batch.mutate({ ids: selected, action: { action: 'tags', tagIds: [tagChoice] } });
                else if (bulkDialog === 'move')
                  batch.mutate({ ids: selected, action: { action: 'move', accountId: bulkValue } });
                else if (bulkDialog)
                  batch.mutate({
                    ids: selected,
                    action: { action: bulkDialog, value: bulkValue || null },
                  });
              }}
            >
              Apply to {selected.length}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </m.div>
  );
}
