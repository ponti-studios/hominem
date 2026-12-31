import { List } from '@ponti-studios/ui/data-display';
import { type FormSectionOption, FormSection, SearchInput } from '@ponti-studios/ui/forms';
import { ScrollArea } from '@ponti-studios/ui/layout';
import { FiltersSheet } from '@ponti-studios/ui/overlays';
import { format, isValid, parseISO } from 'date-fns';
import { X } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { TransactionFilterValues } from '~/modules/finance/hooks/use-transaction-filters';

const TYPE_OPTIONS = [
  { value: 'income', label: 'Income' },
  { value: 'expense', label: 'Expense' },
  { value: 'transfer', label: 'Transfer' },
] as const;

const STATUS_OPTIONS = [
  { value: 'uncategorized', label: 'Uncategorized' },
  { value: 'excluded', label: 'Excluded' },
] as const;

const SORT_OPTIONS = [
  { value: '', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'biggest', label: 'Biggest first' },
  { value: 'smallest', label: 'Smallest first' },
] as const;

/** A filter's choices, with "All" first to clear it. */
function withAll(options: readonly FormSectionOption[]): FormSectionOption[] {
  return [{ value: '', label: 'All' }, ...options];
}

function describeDay(prefix: string, value: string) {
  const day = value ? parseISO(value) : null;
  return day && isValid(day) ? `${prefix} ${format(day, 'MMM d')}` : null;
}

/**
 * What's typed shows right away; the list hears about it once the typing pauses. A new value from
 * outside (a link, the back button) replaces what's in the box.
 */
function Search({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [text, setText] = useState(value);
  const [sent, setSent] = useState(value);
  const [seenValue, setSeenValue] = useState(value);

  if (value !== seenValue) {
    setSeenValue(value);
    setSent(value);
    setText(value);
  }

  useEffect(() => {
    if (text === sent) return;
    const timer = window.setTimeout(() => {
      setSent(text);
      onChange(text);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [onChange, sent, text]);

  return (
    <SearchInput
      value={text}
      onChange={setText}
      onClear={() => setText('')}
      placeholder="Search transactions..."
      ariaLabel="Search transactions"
      className="min-w-0 flex-1"
      inputClassName="border-transparent bg-transparent focus:border-transparent focus:bg-muted max-sm:h-11"
    />
  );
}

/** An amount saves when you leave the box, so the list isn't refetched on every digit. */
function Amount({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <FormSection.Input
      defaultValue={value}
      inputMode="decimal"
      // Starts over when the filter is changed from outside, as "Clear filters" does.
      key={value}
      label={label}
      onBlur={(event) => {
        const next = event.target.value.replaceAll(/[^\d.]/g, '');
        event.target.value = next;
        if (next !== value) onChange(next);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
      placeholder="Any"
    />
  );
}

type Props = {
  id?: string;
  values: TransactionFilterValues;
  onChange: (patch: Partial<TransactionFilterValues>) => void;
  onClear: () => void;
  accounts: readonly { id: string; name: string }[];
  /** Pins the list to one account: no account picker and no account chip. */
  accountLocked?: boolean;
  categories: readonly { name: string }[];
  tags: readonly { id: string; name: string }[];
};

type Applied = {
  key: string;
  label: string;
  /** Undoes just this one. */
  remove: Partial<TransactionFilterValues>;
};

/** What's narrowing the list, one entry for each thing that can be taken off by itself. */
function appliedFilters(
  values: TransactionFilterValues,
  accounts: Props['accounts'],
  tags: Props['tags'],
): Applied[] {
  const entry = (key: string, label: string | null | undefined, remove: Applied['remove']) =>
    label ? [{ key, label, remove }] : [];

  const accountIdSet = new Set(values.accountIds);
  return [
    ...accounts
      .filter(({ id }) => accountIdSet.has(id))
      .flatMap(({ id, name }) =>
        entry(id, name, { accountIds: values.accountIds.filter((other) => other !== id) }),
      ),
    ...entry('category', values.category, { category: '' }),
    ...entry('tag', tags.find(({ id }) => id === values.tag)?.name, { tag: '' }),
    ...entry('type', TYPE_OPTIONS.find(({ value }) => value === values.type)?.label, { type: '' }),
    ...entry('status', STATUS_OPTIONS.find(({ value }) => value === values.status)?.label, {
      status: '',
    }),
    ...entry('from', describeDay('From', values.from), { from: '' }),
    ...entry('to', describeDay('Until', values.to), { to: '' }),
    ...entry('min', values.min && `At least ${values.min}`, { min: '' }),
    ...entry('max', values.max && `At most ${values.max}`, { max: '' }),
  ];
}

/**
 * One bar: search, and a button that opens every filter and the order. Whatever's switched on
 * shows underneath as chips, each one a tap to remove.
 */
export function TransactionFilters({
  id,
  values,
  onChange,
  onClear,
  accounts,
  accountLocked = false,
  categories,
  tags,
}: Props) {
  const [open, setOpen] = useState(false);
  const filters = appliedFilters(
    accountLocked ? { ...values, accountIds: [] } : values,
    accounts,
    tags,
  );
  const order = values.sort ? SORT_OPTIONS.find(({ value }) => value === values.sort) : undefined;
  const chips: Applied[] = [
    ...(order ? [{ key: 'sort', label: order.label, remove: { sort: '' as const } }] : []),
    ...filters,
  ];

  return (
    <List.Search id={id} className="scroll-mt-20 gap-1 bg-transparent p-2">
      <div className="flex items-center gap-1">
        <Search value={values.search} onChange={(search) => onChange({ search })} />
        <FiltersSheet
          applied={filters.map(({ label }) => label)}
          onClear={onClear}
          onOpenChange={setOpen}
          open={open}
          trigger="button"
        >
          <FormSection.Picker
            label="Sort"
            onPick={(value) =>
              onChange({ sort: SORT_OPTIONS.find((option) => option.value === value)?.value ?? '' })
            }
            options={SORT_OPTIONS}
            value={values.sort}
            placeholder="Newest first"
          />
          {accountLocked ? null : (
            <FormSection.MultiPicker
              label="Account"
              onChange={(accountIds) => onChange({ accountIds })}
              options={accounts.map(({ id, name }) => ({ value: id, label: name }))}
              values={values.accountIds}
            />
          )}
          <FormSection.Picker
            label="Category"
            onPick={(category) => onChange({ category })}
            options={withAll(categories.map(({ name }) => ({ value: name, label: name })))}
            value={values.category}
          />
          <FormSection.Picker
            label="Tag"
            onPick={(tag) => onChange({ tag })}
            options={withAll(tags.map(({ id, name }) => ({ value: id, label: name })))}
            value={values.tag}
          />
          <FormSection.Picker
            label="Type"
            onPick={(value) =>
              onChange({ type: TYPE_OPTIONS.find((option) => option.value === value)?.value ?? '' })
            }
            options={withAll(TYPE_OPTIONS)}
            value={values.type}
          />
          <FormSection.Picker
            label="Status"
            onPick={(value) =>
              onChange({
                status: STATUS_OPTIONS.find((option) => option.value === value)?.value ?? '',
              })
            }
            options={withAll(STATUS_OPTIONS)}
            value={values.status}
          />
          <FormSection.Date
            label="From date"
            onValueChange={(value) => onChange({ from: value ?? '' })}
            value={values.from}
          />
          <FormSection.Date
            label="To date"
            onValueChange={(value) => onChange({ to: value ?? '' })}
            value={values.to}
          />
          <Amount label="Min amount" onChange={(min) => onChange({ min })} value={values.min} />
          <Amount label="Max amount" onChange={(max) => onChange({ max })} value={values.max} />
        </FiltersSheet>
      </div>

      {chips.length > 0 ? (
        <ScrollArea aria-label="Active filters" className="px-1 pb-1" role="group">
          {chips.map((chip) => (
            <button
              aria-label={`Remove ${chip.label}`}
              className="mr-2 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-foreground pr-2.5 pl-3 text-sm font-medium whitespace-nowrap text-background outline-none transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring max-sm:h-9"
              key={chip.key}
              onClick={() => onChange(chip.remove)}
              type="button"
            >
              {chip.label}
              <X aria-hidden className="size-3.5" />
            </button>
          ))}
        </ScrollArea>
      ) : null}
    </List.Search>
  );
}
