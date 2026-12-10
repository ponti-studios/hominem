import type {
  AccountListOutput,
  TransactionListOutput,
  TransactionOptionsOutput,
} from '@hominem/rpc/finance';
import { DatePicker } from '@ponti-studios/ui/forms';
import { format, isValid, parseISO } from 'date-fns';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  CornerDownLeft,
  Search,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';

import { FormSection, type FormSectionOption } from '~/components/design';
import { Button } from '~/components/ui/button';
import { buildPaletteIndex, searchPalette, type PaletteItem } from '~/lib/navigation';
import { cn } from '~/lib/utils';
import { useFinanceQuery } from '~/modules/finance/lib/api';
import { formatCurrency } from '~/modules/finance/lib/number.utils';

type FinanceResult = {
  key: string;
  label: string;
  detail: string;
  path: string;
  kind: 'account' | 'transaction';
};
type PaletteResult = PaletteItem | FinanceResult;

const TYPE_OPTIONS = [
  { value: 'income', label: 'Income' },
  { value: 'expense', label: 'Expense' },
  { value: 'transfer', label: 'Transfer' },
];

const STATUS_OPTIONS = [
  { value: 'uncategorized', label: 'Uncategorized' },
  { value: 'excluded', label: 'Excluded' },
  { value: 'queued', label: 'Queued' },
];

/** A filter's choices, with "All" first to clear it. */
function withAll(options: FormSectionOption[]): FormSectionOption[] {
  return [{ value: '', label: 'All' }, ...options];
}

/** The kit date picker without its own box, so it sits in the list like any other row. */
const dateRowClass =
  '[&_[data-slot=date-picker-field]]:min-h-12 [&_[data-slot=date-picker-field]]:rounded-none [&_[data-slot=date-picker-field]]:border-0 [&_[data-slot=date-picker-field]]:bg-transparent [&_[data-slot=date-picker-field]]:pr-1.5 [&_[data-slot=date-picker-field]]:pl-3.5 [&_[data-slot=date-picker-field]]:ring-inset';

function describeDay(prefix: string, value: string | null) {
  const day = value ? parseISO(value) : null;
  return day && isValid(day) ? `${prefix} ${format(day, 'MMM d')}` : null;
}

const KIND_LABEL: Record<string, string> = {
  account: 'Accounts',
  transaction: 'Transactions',
  domain: 'Domains',
  page: 'Pages',
  action: 'Actions',
};

const FILTER_KEYS = new Set([
  'search',
  'account',
  'category',
  'tag',
  'type',
  'from',
  'to',
  'status',
  'min',
  'max',
]);

function normalize(value: string) {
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

function parseAmountSearch(query: string) {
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

function isPaletteItem(result: PaletteResult): result is PaletteItem {
  return result.kind === 'domain' || result.kind === 'page' || result.kind === 'action';
}

function isFinanceTransactions(pathname: string) {
  return pathname === '/finance/transactions';
}

function getEmptyMessage(query: string) {
  if (query.trim().length < 2) return 'Search transactions, accounts, or anything to jump to.';
  return `No matches for “${query}”.`;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [active, setActive] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // Latest-callback ref so the Escape listener subscribes once per open
  // instead of on every parent render. Written from an effect so the ref
  // only ever holds a callback from a committed render.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  const index = useMemo(() => buildPaletteIndex(), []);
  const financeQuery = normalize(query);
  const financeSearch = normalize(debouncedQuery);
  const amountSearch = parseAmountSearch(financeSearch);
  const readyToSearch = financeQuery.length >= 2;
  const transactionsPath = isFinanceTransactions(location.pathname);

  const accountsQuery = useFinanceQuery<AccountListOutput>(
    ['finance', 'accounts', 'list'],
    ({ finance }) =>
      finance.accounts.list
        .$get({ query: { includeInactive: 'false' } })
        .then((response) => response.json()),
    { enabled: open, staleTime: 60_000 },
  );
  const transactionsQuery = useFinanceQuery<TransactionListOutput>(
    ['finance', 'transactions', 'palette-search', financeSearch],
    ({ finance }) =>
      finance.transactions.list
        .$get({
          query: {
            ...(amountSearch
              ? { min: String(amountSearch.min), max: String(amountSearch.max) }
              : { search: financeSearch }),
            limit: '8',
          },
        })
        .then((response) => response.json()),
    { enabled: open && financeSearch.length >= 2, staleTime: 30_000 },
  );
  const optionsQuery = useFinanceQuery<TransactionOptionsOutput>(
    ['finance', 'transactions', 'options'],
    ({ finance }) => finance.transactions.options.$get().then((response) => response.json()),
    { enabled: open && transactionsPath, staleTime: 60_000 },
  );

  const accounts = useMemo(() => {
    if (!readyToSearch || amountSearch) return [];
    return (accountsQuery.data?.accounts ?? []).filter((account) =>
      fuzzyIncludes(normalize(`${account.name} ${account.accountType}`), financeQuery),
    );
  }, [accountsQuery.data?.accounts, amountSearch, financeQuery, readyToSearch]);
  const transactions =
    readyToSearch && financeSearch === financeQuery ? (transactionsQuery.data?.data ?? []) : [];
  const transactionParams = new URLSearchParams();
  if (amountSearch) {
    transactionParams.set('min', String(amountSearch.min));
    transactionParams.set('max', String(amountSearch.max));
  } else if (financeSearch) {
    transactionParams.set('search', financeSearch);
  }
  const navigation = searchPalette(index, query);
  // What's narrowing the list, for the Filters row.
  const appliedFilters = [
    accountsQuery.data?.accounts.find(({ id }) => id === searchParams.get('account'))?.name,
    searchParams.get('category'),
    optionsQuery.data?.tags.find(({ id }) => id === searchParams.get('tag'))?.name,
    TYPE_OPTIONS.find(({ value }) => value === searchParams.get('type'))?.label,
    STATUS_OPTIONS.find(({ value }) => value === searchParams.get('status'))?.label,
    describeDay('From', searchParams.get('from')),
    describeDay('Until', searchParams.get('to')),
  ].filter(Boolean);
  // One or two read fine by name. Past that it's just noise, so count them.
  const filterSummary =
    appliedFilters.length > 2 ? `${appliedFilters.length} applied` : appliedFilters.join(', ');
  // Where the primary button goes: the transactions list with the filters and search applied.
  const applyParams = new URLSearchParams(searchParams);
  applyParams.delete('transactionId');
  if (amountSearch) {
    applyParams.delete('search');
    applyParams.set('min', String(amountSearch.min));
    applyParams.set('max', String(amountSearch.max));
  } else if (query.trim()) {
    applyParams.set('search', query.trim());
    applyParams.delete('min');
    applyParams.delete('max');
  }
  const applyPath = `/finance/transactions?${applyParams.toString()}`;
  const showApply = transactionsPath && (filtersOpen || readyToSearch);
  // The open filters take the results' place.
  const hideList = filtersOpen && transactionsPath;
  const results: PaletteResult[] = [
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
  const activeFilterCount = (() => {
    let count = 0;
    for (const [key, value] of searchParams.entries()) {
      if (value && key !== 'max' && FILTER_KEYS.has(key)) count += 1;
    }
    return count;
  })();

  // Reset transient state the moment the palette opens (render-time
  // adjustment, not an effect, per React's "you might not need an effect").
  if (open && !wasOpen) {
    setWasOpen(true);
    setQuery('');
    setDebouncedQuery('');
    setActive(0);
    setFiltersOpen(false);
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 120);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open]);

  // Clamped during render so a shrinking result list can never leave the
  // highlight out of bounds — no state-adjustment effect needed.
  const activeIndex = Math.min(active, Math.max(results.length - 1, 0));

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  function go(path: string) {
    onClose();
    void navigate(path, { viewTransition: true });
  }

  function updateFilter(key: string, value: string) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        next.delete('transactionId');
        return next;
      },
      { replace: true },
    );
  }

  function clearFilters() {
    setSearchParams(new URLSearchParams(), { replace: true });
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (results.length) setActive((current) => Math.min(current + 1, results.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (results.length) setActive((current) => Math.max(current - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const result = hideList ? undefined : results[activeIndex];
      if (result) go(result.path);
      else if (showApply) go(applyPath);
      else if (query.trim()) go(`/finance/transactions?search=${encodeURIComponent(query.trim())}`);
    }
  }

  function onDialogKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    if (filtersOpen) setFiltersOpen(false);
    else onClose();
  }

  let lastKind = '';

  return (
    <AnimatePresence>
      {open ? (
        <m.div
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-[80] flex items-start justify-center px-4 pt-4 sm:pt-[10vh]"
          exit={{ opacity: 0 }}
          initial={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
        >
          <div
            aria-hidden
            className="absolute inset-0 bg-black/55 backdrop-blur-sm"
            onClick={onClose}
          />
          <m.div
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="relative flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-background shadow-2xl sm:max-h-[90dvh]"
            exit={{ opacity: 0, scale: 0.97, y: -8 }}
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            role="dialog"
            aria-modal="true"
            aria-label="Search and commands"
            onKeyDown={onDialogKeyDown}
            transition={{ type: 'spring', stiffness: 480, damping: 36 }}
          >
            <div className="flex items-center gap-3 px-4">
              <Search aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              <input
                ref={inputRef}
                aria-label="Search transactions, accounts, pages, and actions"
                autoComplete="off"
                className="h-16 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActive(0);
                  setFiltersOpen(false);
                }}
                onKeyDown={onKeyDown}
                placeholder="Search transactions, accounts, pages…"
                role="combobox"
                aria-expanded="true"
                aria-controls="palette-list"
                aria-activedescendant={results.length ? `palette-item-${activeIndex}` : undefined}
                spellCheck={false}
                value={query}
              />
            </div>

            {transactionsPath ? (
              <button
                aria-expanded={filtersOpen}
                className="flex min-h-12 shrink-0 items-center gap-3 border-t border-border px-4 text-left text-sm"
                onClick={() => setFiltersOpen((current) => !current)}
                type="button"
              >
                <SlidersHorizontal aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                <span className="font-medium text-foreground">Filters</span>
                <span className="ml-auto min-w-0 truncate text-muted-foreground">
                  {filterSummary || 'None'}
                </span>
                <ChevronDown
                  aria-hidden
                  className={cn(
                    'size-4 shrink-0 text-muted-foreground transition-transform',
                    filtersOpen && 'rotate-180',
                  )}
                />
              </button>
            ) : null}

            <AnimatePresence initial={false}>
              {filtersOpen && transactionsPath ? (
                <m.section
                  animate={{ opacity: 1, y: 0 }}
                  aria-label="Transaction filters"
                  className="max-h-[55vh] overflow-y-auto border-t border-border px-4 py-4"
                  exit={{ opacity: 0, y: -4 }}
                  initial={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                >
                  <FormSection>
                    <FormSection.Picker
                      label="Account"
                      value={searchParams.get('account') ?? ''}
                      onPick={(value) => updateFilter('account', value)}
                      options={withAll(
                        (accountsQuery.data?.accounts ?? []).map(({ id, name }) => ({
                          value: id,
                          label: name,
                        })),
                      )}
                    />
                    <FormSection.Picker
                      label="Category"
                      value={searchParams.get('category') ?? ''}
                      onPick={(value) => updateFilter('category', value)}
                      options={withAll(
                        (optionsQuery.data?.categories ?? []).map(({ name }) => ({
                          value: name,
                          label: name,
                        })),
                      )}
                    />
                    <FormSection.Picker
                      label="Tag"
                      value={searchParams.get('tag') ?? ''}
                      onPick={(value) => updateFilter('tag', value)}
                      options={withAll(
                        (optionsQuery.data?.tags ?? []).map(({ id, name }) => ({
                          value: id,
                          label: name,
                        })),
                      )}
                    />
                    <FormSection.Picker
                      label="Type"
                      value={searchParams.get('type') ?? ''}
                      onPick={(value) => updateFilter('type', value)}
                      options={withAll(TYPE_OPTIONS)}
                    />
                    <FormSection.Picker
                      label="Status"
                      value={searchParams.get('status') ?? ''}
                      onPick={(value) => updateFilter('status', value)}
                      options={withAll(STATUS_OPTIONS)}
                    />
                    <DatePicker
                      className={dateRowClass}
                      label="From date"
                      onValueChange={(value) => updateFilter('from', value ?? '')}
                      value={searchParams.get('from') ?? ''}
                    />
                    <DatePicker
                      className={dateRowClass}
                      label="To date"
                      onValueChange={(value) => updateFilter('to', value ?? '')}
                      value={searchParams.get('to') ?? ''}
                    />
                  </FormSection>
                </m.section>
              ) : null}
            </AnimatePresence>

            <div
              ref={listRef}
              id="palette-list"
              role="listbox"
              className="max-h-[46vh] min-h-0 flex-1 overflow-y-auto border-t border-border p-2"
              hidden={hideList}
            >
              {readyToSearch &&
              (financeSearch !== financeQuery ||
                accountsQuery.isLoading ||
                transactionsQuery.isLoading) ? (
                <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
                  Searching Finance…
                </p>
              ) : null}
              {accountsQuery.error || transactionsQuery.error ? (
                <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
                  Some Finance results are unavailable right now.
                </p>
              ) : null}
              {results.length === 0 && (query.trim().length < 2 || !transactionsQuery.isLoading) ? (
                <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                  {getEmptyMessage(query)}
                </p>
              ) : null}
              {results.map((result, position) => {
                const header =
                  result.kind !== lastKind ? (
                    <p
                      key={`header-${result.kind}`}
                      className="px-3 pt-3 pb-1 font-mono text-[10px] tracking-[0.16em] text-muted-foreground uppercase"
                    >
                      {KIND_LABEL[result.kind]}
                    </p>
                  ) : null;
                lastKind = result.kind;
                const financeResult = !isPaletteItem(result);
                return (
                  <div key={result.key}>
                    {header}
                    <button
                      aria-selected={position === activeIndex}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors',
                        position === activeIndex ? 'bg-muted' : 'bg-transparent',
                      )}
                      data-index={position}
                      id={`palette-item-${position}`}
                      onClick={() => go(result.path)}
                      onMouseMove={() => setActive(position)}
                      role="option"
                      type="button"
                    >
                      <span
                        aria-hidden
                        className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
                      >
                        {result.kind === 'account' ? <Wallet className="size-4" /> : null}
                        {result.kind === 'transaction' ? <Check className="size-4" /> : null}
                        {isPaletteItem(result) ? (
                          <span className="size-1.5 rounded-full bg-primary" />
                        ) : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-foreground">
                          {result.label}
                        </span>
                        {financeResult ? (
                          <span className="block truncate text-xs text-muted-foreground">
                            {result.detail}
                          </span>
                        ) : null}
                      </span>
                      {position === activeIndex ? (
                        <CornerDownLeft aria-hidden className="size-4 shrink-0 text-foreground" />
                      ) : (
                        <ArrowUpRight
                          aria-hidden
                          className="size-4 shrink-0 text-muted-foreground"
                        />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
            {showApply ? (
              <div className="flex flex-col gap-1 border-t border-border p-3">
                <Button className="w-full" onClick={() => go(applyPath)} type="button">
                  {filtersOpen ? 'Apply filters' : 'Show all results'}
                </Button>
                {filtersOpen && activeFilterCount ? (
                  <Button className="w-full" onClick={clearFilters} type="button" variant="ghost">
                    Clear filters
                  </Button>
                ) : null}
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-4 py-2.5 font-mono text-[10px] tracking-wider text-muted-foreground uppercase sm:px-5">
              <span>↑↓ navigate</span>
              <span>↵ open</span>
              <span className="ml-auto">esc close</span>
            </div>
          </m.div>
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
