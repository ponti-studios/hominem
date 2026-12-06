import type { TransactionListOutput } from '@hominem/rpc/finance';
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight } from 'lucide-react';

import { Currency, List } from '~/components/design';
import { cn } from '~/lib/utils';

export type FinanceTransactionData = TransactionListOutput['data'][number];

type FinanceTransactionProps = {
  transaction: FinanceTransactionData;
  selected?: boolean;
  entranceIndex?: number;
  suggestion?: string | null;
  queued?: boolean;
  onSelect?: () => void;
  onOpen?: () => void;
  /** The in/out/transfer arrow before the name. On by default; the amount already carries the sign. */
  showDirection?: boolean;
  /** Makes the category itself a button that opens the category picker for this row. */
  onPickCategory?: () => void;
};

// Shared by the header and the rows so the columns line up.
const categoryColumnClass = 'hidden w-44 truncate text-left sm:block';
const amountColumnClass = 'w-28 shrink-0 text-right';
// Sits above the row's stretched open-button, like the checkbox does.
const categoryButtonClass =
  'relative z-10 -mx-1.5 rounded-md px-1.5 py-0.5 text-left outline-none transition-colors hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring';
const checkboxClass =
  'relative z-10 size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

export function FinanceTransactionHeader({
  checked,
  onSelect,
}: {
  checked: boolean;
  onSelect: () => void;
}) {
  return (
    <div className="flex min-h-10 items-center justify-between gap-4 px-4 text-xs font-medium tracking-wide text-muted-foreground uppercase sm:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <input
          type="checkbox"
          checked={checked}
          onChange={onSelect}
          aria-label="Select visible transactions"
          className={checkboxClass}
        />
        <span>Merchant</span>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <span className={categoryColumnClass}>Category</span>
        <span className={amountColumnClass}>Amount</span>
      </div>
    </div>
  );
}

export function FinanceTransaction({
  transaction,
  selected = false,
  entranceIndex,
  suggestion,
  queued = false,
  onSelect,
  onOpen,
  showDirection = true,
  onPickCategory,
}: FinanceTransactionProps) {
  const amount = Number(transaction.amount);
  const name = transaction.merchantName || transaction.description || 'Transaction';
  const category = transaction.categoryName || suggestion || 'Uncategorized';
  const isSuggestion = !transaction.categoryName && Boolean(suggestion);
  const categoryLine = `${category}${isSuggestion ? ' · Suggested' : ''}${queued ? ' · Queued' : ''}`;
  const Direction =
    transaction.transactionType === 'transfer'
      ? ArrowLeftRight
      : amount < 0
        ? ArrowUpRight
        : ArrowDownLeft;

  const categoryLabel = `Change category for ${name}`;

  // Typed up front so the custom property needs no cast.
  const entranceStyle: (React.CSSProperties & { '--ledger-enter': number }) | undefined =
    entranceIndex === undefined ? undefined : { '--ledger-enter': entranceIndex };

  return (
    <li
      className={cn(
        'relative',
        onOpen && 'transition-colors duration-150 hover:bg-muted',
        entranceIndex !== undefined && 'finance-transaction-enter',
        selected && 'bg-muted',
      )}
      style={entranceStyle}
    >
      <List.Row
        leading={
          <>
            {onSelect ? (
              <input
                type="checkbox"
                checked={selected}
                onChange={onSelect}
                aria-label={`Select ${name}`}
                className={checkboxClass}
              />
            ) : null}
            {showDirection ? (
              <Direction className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            ) : null}
          </>
        }
        title={
          onOpen ? (
            // The pseudo-element stretches the hit area over the whole row.
            <button
              type="button"
              onClick={onOpen}
              title={name}
              className="block max-w-full truncate text-left outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
            >
              {name}
            </button>
          ) : (
            <span title={name}>{name}</span>
          )
        }
        subtitle={
          onPickCategory ? (
            <button
              type="button"
              onClick={onPickCategory}
              aria-label={categoryLabel}
              className={categoryButtonClass}
            >
              {categoryLine}
            </button>
          ) : (
            categoryLine
          )
        }
        // Indented past the leading controls so it sits under the name.
        subtitleClassName={cn(
          'sm:hidden',
          // 24px for each leading control (a 16px box plus its gap), so it sits under the name.
          onSelect && showDirection ? 'pl-12' : onSelect || showDirection ? 'pl-6' : undefined,
        )}
        meta={
          onPickCategory ? (
            <button
              type="button"
              onClick={onPickCategory}
              aria-label={categoryLabel}
              title={categoryLine}
              className={cn(categoryColumnClass, categoryButtonClass, isSuggestion && 'italic')}
            >
              {categoryLine}
            </button>
          ) : (
            <span
              className={cn(categoryColumnClass, isSuggestion && 'italic')}
              title={categoryLine}
            >
              {categoryLine}
            </span>
          )
        }
        trailing={
          <Currency
            amount={amount}
            currencyCode={transaction.currencyCode}
            className={cn(
              amountColumnClass,
              'text-sm font-medium text-foreground',
              transaction.excluded && 'text-muted-foreground line-through',
            )}
          />
        }
      />
    </li>
  );
}
