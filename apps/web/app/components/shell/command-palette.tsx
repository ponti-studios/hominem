import { queryKeys } from '@hominem/rpc';
import type { AccountListOutput, TransactionListOutput } from '@hominem/rpc/finance';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { buildPaletteIndex, searchPalette } from '~/lib/navigation';
import { useFinanceQuery } from '~/modules/finance/lib/api';

import {
  buildResults,
  buildTransactionParams,
  handlePaletteKeyDown,
  normalize,
  parseAmountSearch,
  searchAccounts,
  selectTransactions,
} from './command-palette-helpers';
import { PaletteFooter, PaletteResults, PaletteSearchInput } from './command-palette-parts';

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [active, setActive] = useState(0);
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
  const accountsQuery = useFinanceQuery<AccountListOutput>(
    queryKeys.finance.accounts.list,
    ({ finance }) =>
      finance.accounts.list
        .$get({ query: { includeInactive: 'false' } })
        .then((response) => response.json()),
    { enabled: open, staleTime: 60_000 },
  );
  const transactionsQuery = useFinanceQuery<TransactionListOutput>(
    queryKeys.finance.transactions.paletteSearch(financeSearch),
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
  const accounts = useMemo(
    () => searchAccounts(accountsQuery.data?.accounts, readyToSearch, amountSearch, financeQuery),
    [accountsQuery.data?.accounts, amountSearch, financeQuery, readyToSearch],
  );
  const transactions = selectTransactions(
    readyToSearch,
    financeSearch,
    financeQuery,
    transactionsQuery.data,
  );
  const transactionParams = buildTransactionParams(amountSearch, financeSearch);
  const navigation = searchPalette(index, query);
  const results = buildResults(accounts, transactions, transactionParams, navigation);

  // Reset transient state the moment the palette opens (render-time
  // adjustment, not an effect, per React's "you might not need an effect").
  if (open && !wasOpen) {
    setWasOpen(true);
    setQuery('');
    setDebouncedQuery('');
    setActive(0);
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

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    handlePaletteKeyDown({ activeIndex, event, go, query, results, setActive });
  }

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
            transition={{ type: 'spring', stiffness: 480, damping: 36 }}
          >
            <PaletteSearchInput
              activeIndex={activeIndex}
              inputRef={inputRef}
              onChange={(value) => {
                setQuery(value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              resultCount={results.length}
              value={query}
            />
            <PaletteResults
              accountsLoading={accountsQuery.isLoading}
              activeIndex={activeIndex}
              financeQuery={financeQuery}
              financeSearch={financeSearch}
              hasError={Boolean(accountsQuery.error || transactionsQuery.error)}
              listRef={listRef}
              onHover={setActive}
              onSelect={go}
              query={query}
              readyToSearch={readyToSearch}
              results={results}
              transactionsLoading={transactionsQuery.isLoading}
            />
            <PaletteFooter />
          </m.div>
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
