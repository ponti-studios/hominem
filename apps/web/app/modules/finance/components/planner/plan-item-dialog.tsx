import { useState } from 'react';

import { ActionDialog, AmountField, FilterTabs } from '~/components/design';
import { Button } from '~/components/ui/button';
import { currencySymbol } from '~/modules/finance/lib/number.utils';
import type { PlanItem, PlanRepeat } from '~/modules/finance/lib/plan';

type Direction = 'spend' | 'income';

type Props = {
  /** The item being edited, or `null` for a new one. */
  item: PlanItem | null;
  currencyCode: string;
  today: string;
  /** The date a new item starts on: the last one added, so a run of gifts is one date. */
  defaultDate: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (item: Omit<PlanItem, 'id'>) => void;
  onRemove?: () => void;
};

/** One planned transaction: what, how much, which way, when. */
export function PlanItemDialog({
  item,
  currencyCode,
  today,
  defaultDate,
  open,
  onOpenChange,
  onSave,
  onRemove,
}: Props) {
  const [name, setName] = useState(item?.name ?? '');
  const [amount, setAmount] = useState(item ? String(Math.abs(item.amount)) : '');
  const [direction, setDirection] = useState<Direction>(
    item && item.amount > 0 ? 'income' : 'spend',
  );
  const [date, setDate] = useState(item?.date ?? defaultDate);
  const [dateChosen, setDateChosen] = useState(false);
  const [repeat, setRepeat] = useState<PlanRepeat>(item?.repeat ?? 'once');
  const value = Number(amount);
  const valid = Number.isFinite(value) && value > 0 && date !== '';

  // Moving to a repeating plan restarts it today unless she's picked a date, so the first
  // paycheck or bill can't quietly land weeks after the ones she's counting on.
  const changeRepeat = (next: PlanRepeat) => {
    setRepeat(next);
    if (next !== 'once' && !dateChosen && date > today) setDate(today);
  };

  const save = () => {
    if (!valid) return;
    onSave({
      name: name.trim() || 'Planned',
      amount: direction === 'spend' ? -value : value,
      date,
      repeat,
    });
    onOpenChange(false);
  };

  const dateLabel = repeat !== 'once' ? 'Starts' : date < today ? 'Date · already spent' : 'Date';

  return (
    <ActionDialog
      onOpenChange={onOpenChange}
      open={open}
      title={item ? 'Planned' : 'Plan a transaction'}
    >
      <AmountField
        ariaLabel="Amount"
        autoFocus
        className="pt-4 pb-1"
        decimals={2}
        onChange={setAmount}
        selectOnFocus={Boolean(item)}
        symbol={currencySymbol(currencyCode)}
        value={amount}
      />
      <div className="mt-3 flex justify-center">
        <FilterTabs
          ariaLabel="Direction"
          onChange={setDirection}
          options={[
            { value: 'spend', label: 'Spend' },
            { value: 'income', label: 'Income' },
          ]}
          value={direction}
        />
      </div>
      <div className="mt-2 flex justify-center">
        <FilterTabs
          ariaLabel="Repeats"
          onChange={changeRepeat}
          options={[
            { value: 'once', label: 'Once' },
            { value: 'weekly', label: 'Weekly' },
            { value: 'biweekly', label: '2 weeks' },
            { value: 'monthly', label: 'Monthly' },
          ]}
          value={repeat}
        />
      </div>
      <div className="mt-4 divide-y divide-border/60 overflow-hidden rounded-xl bg-muted">
        <label className="flex h-12 items-center justify-between gap-3 px-3.5 text-[15px]">
          Name
          <input
            className="min-w-0 flex-1 bg-transparent text-right text-foreground outline-none placeholder:text-muted-foreground"
            onChange={(event) => setName(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
            placeholder="Planned"
            value={name}
          />
        </label>
        <label className="flex h-12 items-center justify-between gap-3 px-3.5 text-[15px]">
          {dateLabel}
          <input
            className="bg-transparent text-right text-foreground outline-none"
            onChange={(event) => {
              setDate(event.target.value);
              setDateChosen(true);
            }}
            type="date"
            value={date}
          />
        </label>
      </div>
      <Button
        className="mt-4 h-11 w-full rounded-xl text-[15px]"
        disabled={!valid}
        onClick={save}
        type="button"
      >
        {item ? 'Save' : 'Add'}
      </Button>
      {onRemove ? (
        <Button
          className="mt-2 h-11 w-full rounded-xl text-[15px]"
          onClick={() => {
            onRemove();
            onOpenChange(false);
          }}
          type="button"
          variant="ghost"
        >
          Remove
        </Button>
      ) : null}
    </ActionDialog>
  );
}
