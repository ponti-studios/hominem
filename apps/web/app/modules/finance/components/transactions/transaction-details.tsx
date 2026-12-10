import { DatePicker } from '@ponti-studios/ui/forms';
import { useRef, useState } from 'react';

import { FormSection, type FormSectionOption } from '~/components/design';
import { cn } from '~/lib/utils';
import { formatExactCurrency } from '~/modules/finance/lib/number.utils';

/** What the transaction dialog edits. */
export type TransactionDraft = {
  merchant: string;
  description: string;
  amount: string;
  date: string;
  accountId: string;
  categoryId: string;
  notes: string;
};

type TransactionDetailsProps = {
  draft: TransactionDraft;
  currencyCode: string;
  accounts: readonly FormSectionOption[];
  categories: readonly FormSectionOption[];
  onChange: (patch: Partial<TransactionDraft>) => void;
  /** Persist the draft. Pickers pass their new value, which isn't in `draft` yet. */
  onSave: (patch?: Partial<TransactionDraft>) => void;
};

// Same box focused or not, so nothing moves when you start typing.
const heroInputClass =
  '-mx-2 w-[calc(100%+1rem)] rounded-lg bg-transparent px-2 text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:bg-muted focus:bg-muted';

function isAmount(value: string) {
  return value.trim() !== '' && Number.isFinite(Number(value));
}

/**
 * A transaction you edit where you read it. Every field is a real input that looks like text,
 * and leaving a changed field saves it.
 */
export function TransactionDetails({
  draft,
  currencyCode,
  accounts,
  categories,
  onChange,
  onSave,
}: TransactionDetailsProps) {
  const [editingAmount, setEditingAmount] = useState(false);
  const valueAtFocus = useRef('');

  /** Props for a text input: remember the starting value, save only if it changed. */
  const field = (key: keyof TransactionDraft) => ({
    value: draft[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      onChange({ [key]: event.target.value }),
    onFocus: () => {
      valueAtFocus.current = draft[key];
    },
    onBlur: () => {
      if (draft[key] !== valueAtFocus.current) onSave();
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter') event.currentTarget.blur();
    },
  });
  const amount = field('amount');
  const date = field('date');

  return (
    <>
      <div>
        <input
          {...field('merchant')}
          aria-label="Merchant"
          placeholder="Add merchant"
          data-keep-font-size
          className={cn(heroInputClass, 'py-1 text-lg font-medium')}
        />
        <input
          {...amount}
          aria-label="Amount"
          inputMode="decimal"
          data-keep-font-size
          value={
            editingAmount || !isAmount(draft.amount)
              ? draft.amount
              : formatExactCurrency(Number(draft.amount), currencyCode)
          }
          onFocus={() => {
            setEditingAmount(true);
            amount.onFocus();
          }}
          onBlur={() => {
            setEditingAmount(false);
            // An empty or garbled amount goes back to what it was, never to zero.
            if (!isAmount(draft.amount)) onChange({ amount: valueAtFocus.current });
            else amount.onBlur();
          }}
          className={cn(heroInputClass, 'py-1 text-4xl font-semibold tracking-tight tabular-nums')}
        />
      </div>

      {/* The kit picker has no focus props, so watch focus enter and leave the whole thing. */}
      <div
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) date.onBlur();
        }}
        onFocus={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) date.onFocus();
        }}
      >
        <DatePicker
          label="Date"
          onValueChange={(value) => onChange({ date: value ?? '' })}
          value={draft.date}
        />
      </div>

      <FormSection>
        <FormSection.Picker
          label="Account"
          value={draft.accountId}
          options={accounts}
          onPick={(accountId) => {
            onChange({ accountId });
            onSave({ accountId });
          }}
        />
        <FormSection.Picker
          label="Category"
          value={draft.categoryId}
          options={categories}
          placeholder="Uncategorized"
          onPick={(categoryId) => {
            onChange({ categoryId });
            onSave({ categoryId });
          }}
        />
        <FormSection.Input {...field('description')} label="Description" placeholder="Add" />
        <FormSection.Input {...field('notes')} label="Notes" placeholder="Add" />
      </FormSection>
    </>
  );
}
