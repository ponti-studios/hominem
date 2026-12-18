import { ArrowUpRight, Check, CornerDownLeft, Search, Wallet } from 'lucide-react';
import type { RefObject } from 'react';

import { cn } from '~/lib/utils';

import {
  getEmptyMessage,
  isFinanceSearching,
  isPaletteItem,
  KIND_LABEL,
  type PaletteResult,
} from './command-palette-helpers';

function KindHeader({ kind }: { kind: string }) {
  return (
    <p className="px-3 pt-3 pb-1 font-mono text-[10px] tracking-[0.16em] text-muted-foreground uppercase">
      {KIND_LABEL[kind]}
    </p>
  );
}

function PaletteResultRow({
  active,
  onHover,
  onSelect,
  position,
  result,
}: {
  active: boolean;
  onHover: () => void;
  onSelect: () => void;
  position: number;
  result: PaletteResult;
}) {
  const financeResult = !isPaletteItem(result);
  return (
    <button
      aria-selected={active}
      className={cn(
        'flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors',
        active ? 'bg-muted' : 'bg-transparent',
      )}
      data-index={position}
      id={`palette-item-${position}`}
      onClick={onSelect}
      onMouseMove={onHover}
      role="option"
      type="button"
    >
      <span
        aria-hidden
        className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"
      >
        {result.kind === 'account' ? <Wallet className="size-4" /> : null}
        {result.kind === 'transaction' ? <Check className="size-4" /> : null}
        {isPaletteItem(result) ? <span className="size-1.5 rounded-full bg-primary" /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">{result.label}</span>
        {financeResult ? (
          <span className="block truncate text-xs text-muted-foreground">{result.detail}</span>
        ) : null}
      </span>
      {active ? (
        <CornerDownLeft aria-hidden className="size-4 shrink-0 text-foreground" />
      ) : (
        <ArrowUpRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      )}
    </button>
  );
}

export function PaletteSearchInput({
  activeIndex,
  inputRef,
  onChange,
  onKeyDown,
  resultCount,
  value,
}: {
  activeIndex: number;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (value: string) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  resultCount: number;
  value: string;
}) {
  return (
    <div className="flex items-center gap-3 px-4">
      <Search aria-hidden className="size-5 shrink-0 text-muted-foreground" />
      <input
        ref={inputRef}
        aria-label="Search transactions, accounts, pages, and actions"
        autoComplete="off"
        className="h-16 min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder="Search transactions, accounts, pages…"
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={resultCount ? `palette-item-${activeIndex}` : undefined}
        spellCheck={false}
        value={value}
      />
    </div>
  );
}

export function PaletteResults({
  accountsLoading,
  activeIndex,
  financeQuery,
  financeSearch,
  hasError,
  listRef,
  onHover,
  onSelect,
  query,
  readyToSearch,
  results,
  transactionsLoading,
}: {
  accountsLoading: boolean;
  activeIndex: number;
  financeQuery: string;
  financeSearch: string;
  hasError: boolean;
  listRef: RefObject<HTMLDivElement | null>;
  onHover: (index: number) => void;
  onSelect: (path: string) => void;
  query: string;
  readyToSearch: boolean;
  results: PaletteResult[];
  transactionsLoading: boolean;
}) {
  const searching = isFinanceSearching({
    accountsLoading,
    financeQuery,
    financeSearch,
    readyToSearch,
    transactionsLoading,
  });
  const showEmpty = results.length === 0 && (query.trim().length < 2 || !transactionsLoading);
  let lastKind = '';

  return (
    <div
      ref={listRef}
      id="palette-list"
      role="listbox"
      className="max-h-[46vh] min-h-0 flex-1 overflow-y-auto border-t border-border p-2"
    >
      {searching ? (
        <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
          Searching Finance…
        </p>
      ) : null}
      {hasError ? (
        <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
          Some Finance results are unavailable right now.
        </p>
      ) : null}
      {showEmpty ? (
        <p className="px-3 py-8 text-center text-sm text-muted-foreground">
          {getEmptyMessage(query)}
        </p>
      ) : null}
      {results.map((result, position) => {
        const header =
          result.kind !== lastKind ? (
            <KindHeader key={`header-${result.kind}`} kind={result.kind} />
          ) : null;
        lastKind = result.kind;
        return (
          <div key={result.key}>
            {header}
            <PaletteResultRow
              active={position === activeIndex}
              onHover={() => onHover(position)}
              onSelect={() => onSelect(result.path)}
              position={position}
              result={result}
            />
          </div>
        );
      })}
    </div>
  );
}

export function PaletteFooter() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border px-4 py-2.5 font-mono text-[10px] tracking-wider text-muted-foreground uppercase sm:px-5">
      <span>↑↓ navigate</span>
      <span>↵ open</span>
      <span className="ml-auto">esc close</span>
    </div>
  );
}
