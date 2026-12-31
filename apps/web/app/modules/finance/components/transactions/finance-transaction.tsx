import type { TransactionListOutput } from '@hominem/rpc/finance';
import { CategoryGlyph, Currency, List } from '@ponti-studios/ui/data-display';

import { cn } from '~/lib/utils';

export type FinanceTransactionData = TransactionListOutput['data'][number];

/** What a row shows. Planned items have no ledger record, so they only fill these. */
type FinanceTransactionRow = Pick<
  FinanceTransactionData,
  'amount' | 'merchantName' | 'description' | 'categoryName' | 'currencyCode' | 'excluded'
>;

type FinanceTransactionProps = {
  transaction: FinanceTransactionRow;
  selected?: boolean;
  entranceIndex?: number;
  suggestion?: string | null;
  /** A line under the name, in place of the category suggestion. */
  note?: string | undefined;
  onSelect?: () => void;
  onOpen?: () => void;
  /** Makes the category itself a button that opens the category picker for this row. */
  onPickCategory?: () => void;
};

// Shared by the header and the rows so the columns line up.
const amountColumnClass = 'w-28 shrink-0 text-right';
// Sits above the row's stretched open-button, like the checkbox does.
const glyphButtonClass =
  'relative z-10 flex shrink-0 items-center justify-center rounded-md outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring';
const checkboxClass =
  'relative z-10 size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

function describeTransaction(
  transaction: FinanceTransactionRow,
  suggestion: string | null | undefined,
  noteOverride: string | undefined,
) {
  const name = transaction.merchantName || transaction.description || 'Transaction';
  const category = transaction.categoryName || suggestion || 'Uncategorized';
  const isSuggestion = !transaction.categoryName && Boolean(suggestion);
  const categoryLine = `${category}${isSuggestion ? ' · Suggested' : ''}`;
  const categoryLabel = `Change category for ${name}`;
  // The icon says the category; words only appear for states it can't show.
  const note = noteOverride ?? (isSuggestion ? `Suggested: ${category}` : '');
  return { name, isSuggestion, categoryLine, categoryLabel, note };
}

function entranceStyleFor(entranceIndex: number | undefined) {
  const style: (React.CSSProperties & { '--ledger-enter': number }) | undefined =
    entranceIndex === undefined ? undefined : { '--ledger-enter': entranceIndex };
  return style;
}

function rowClassName(
  onOpen: (() => void) | undefined,
  entranceIndex: number | undefined,
  selected: boolean,
) {
  return cn(
    'relative',
    onOpen && 'transition-colors duration-150 hover:bg-muted',
    entranceIndex !== undefined && 'finance-transaction-enter',
    selected && 'bg-muted',
  );
}

function amountClassName(excluded: boolean) {
  return cn(
    amountColumnClass,
    'text-sm font-medium text-foreground',
    excluded && 'text-muted-foreground line-through',
  );
}

function TransactionCheckbox({
  name,
  selected,
  onSelect,
}: {
  name: string;
  selected: boolean;
  onSelect?: () => void;
}) {
  if (!onSelect) return null;
  return (
    <input
      type="checkbox"
      checked={selected}
      onChange={onSelect}
      aria-label={`Select ${name}`}
      className={checkboxClass}
    />
  );
}

function CategoryGlyphControl({
  glyph,
  categoryLine,
  categoryLabel,
  onPickCategory,
}: {
  glyph: React.ReactNode;
  categoryLine: string;
  categoryLabel: string;
  onPickCategory?: () => void;
}) {
  if (!onPickCategory) {
    return (
      <span
        role="img"
        aria-label={categoryLine}
        title={categoryLine}
        className="flex shrink-0 items-center"
      >
        {glyph}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onPickCategory}
      aria-label={categoryLabel}
      title={categoryLine}
      className={glyphButtonClass}
    >
      {glyph}
    </button>
  );
}

function TransactionTitle({ name, onOpen }: { name: string; onOpen?: () => void }) {
  if (!onOpen) {
    return <span title={name}>{name}</span>;
  }
  return (
    // The pseudo-element stretches the hit area over the whole row.
    <button
      type="button"
      onClick={onOpen}
      title={name}
      className="block max-w-full truncate text-left outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
    >
      {name}
    </button>
  );
}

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
        {/* Same width as the category icon in each row, so the labels line up. */}
        <span aria-hidden className="w-6 shrink-0" />
        <span>Merchant</span>
      </div>
      <div className="flex shrink-0 items-center gap-3">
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
  note: noteOverride,
  onSelect,
  onOpen,
  onPickCategory,
}: FinanceTransactionProps) {
  const amount = Number(transaction.amount);
  const { name, isSuggestion, categoryLine, categoryLabel, note } = describeTransaction(
    transaction,
    suggestion,
    noteOverride,
  );
  const glyph = (
    <CategoryGlyph name={transaction.categoryName || suggestion} suggested={isSuggestion} />
  );

  return (
    <li
      className={rowClassName(onOpen, entranceIndex, selected)}
      // Typed up front so the custom property needs no cast.
      style={entranceStyleFor(entranceIndex)}
    >
      <List.Row
        leading={
          <>
            <TransactionCheckbox name={name} selected={selected} onSelect={onSelect} />
            <CategoryGlyphControl
              glyph={glyph}
              categoryLine={categoryLine}
              categoryLabel={categoryLabel}
              onPickCategory={onPickCategory}
            />
          </>
        }
        title={<TransactionTitle name={name} onOpen={onOpen} />}
        subtitle={note || undefined}
        // Indented past the icon (and checkbox) so it sits under the name.
        subtitleClassName={onSelect ? 'pl-14' : 'pl-8'}
        trailing={
          <Currency
            amount={amount}
            currencyCode={transaction.currencyCode}
            className={amountClassName(transaction.excluded)}
          />
        }
      />
    </li>
  );
}
