import { useState } from 'react';

import { ActionDialog, CategoryGlyph, Meter } from '~/components/design';
import { Button } from '~/components/ui/button';
import { type Filed, useSortActions, useSortQueue } from '~/modules/finance/hooks/use-sort-queue';
import { formatExactCurrency } from '~/modules/finance/lib/number.utils';
import { shortDate } from '~/modules/finance/lib/transfers';

type Queue = ReturnType<typeof useSortQueue>;

const countRows = (groups: Queue['groups']) =>
  groups.reduce((total, group) => total + group.transactions.length, 0);

function MerchantCard({
  group,
  categories,
  disabled,
  onFile,
  onSkip,
}: {
  group: Queue['groups'][number];
  categories: Queue['categories'];
  disabled: boolean;
  onFile: (ids: string[], category: { id: string; name: string }) => void;
  onSkip: () => void;
}) {
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [showAll, setShowAll] = useState(false);
  const ticked = group.transactions.filter(({ id }) => !unticked.has(id));
  const total = ticked.reduce((sum, { amount }) => sum + amount, 0);
  const money = (amount: number) => formatExactCurrency(Math.abs(amount), group.currencyCode);
  const signed = (amount: number) => `${amount > 0 ? '+' : ''}${money(amount)}`;
  const guesses = group.suggestions.flatMap(
    (id) => categories.find((category) => category.id === id) ?? [],
  );
  const choices = showAll ? categories : guesses;

  const toggle = (id: string) => {
    const next = new Set(unticked);
    if (!next.delete(id)) next.add(id);
    setUnticked(next);
  };

  return (
    <div className="mt-3">
      <p className="truncate text-muted-foreground">{group.name}</p>
      <p className="text-3xl font-medium tabular-nums">{signed(total)}</p>
      <ul className="mt-2 max-h-52 divide-y divide-border overflow-y-auto border-y border-border">
        {group.transactions.map((transaction) => (
          <li key={transaction.id}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm has-[:not(:checked)]:text-muted-foreground">
              <input
                checked={!unticked.has(transaction.id)}
                className="size-4 accent-primary"
                onChange={() => toggle(transaction.id)}
                type="checkbox"
              />
              <span className="min-w-0 flex-1 truncate">
                {shortDate(transaction.postedOn)} · {transaction.accountName}
              </span>
              <span className="tabular-nums">{signed(transaction.amount)}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {choices.map((category, index) => (
          <Button
            className="h-auto min-h-12 min-w-0 justify-start gap-1.5 px-2 py-1.5 text-left whitespace-normal"
            disabled={disabled || ticked.length === 0}
            key={category.id}
            onClick={() =>
              onFile(
                ticked.map(({ id }) => id),
                category,
              )
            }
            type="button"
            variant={!showAll && index === 0 ? 'default' : 'outline'}
          >
            <CategoryGlyph
              className={!showAll && index === 0 ? 'text-current' : ''}
              name={category.name}
            />
            <span className="min-w-0 leading-tight break-words">{category.name}</span>
          </Button>
        ))}
      </div>
      <div className="mt-2 flex justify-between">
        <Button onClick={() => setShowAll(!showAll)} type="button" variant="ghost">
          {showAll ? 'Fewer' : 'All categories'}
        </Button>
        <Button disabled={disabled} onClick={onSkip} type="button" variant="ghost">
          Skip
        </Button>
      </div>
    </div>
  );
}

type Last = { filed: Filed; key: string; from: string; to: string };

/**
 * Clears transactions with no category, one merchant at a time, biggest money first, so a few taps
 * fix most of the spending totals. The likeliest category is the dark button. Untick the odd one
 * out and it comes back later by itself. The button only appears when something needs a category.
 */
export function SortTransactions() {
  const [open, setOpen] = useState(false);
  const { groups, categories, isFetching } = useSortQueue();
  const { file, undo, isPending, error } = useSortActions();
  /** Merchants put off, in the order they were; they go to the back of the line. */
  const [later, setLater] = useState<string[]>([]);
  const [last, setLast] = useState<Last | null>(null);
  /** How many there were when this sitting started, for the progress bar. */
  const [started, setStarted] = useState(0);
  const remaining = countRows(groups);
  if (remaining === 0 && !open) return null;
  const sorted = Math.max(started - remaining, 0);

  const place = (key: string) => later.indexOf(key);
  const current = [...groups].sort((a, b) => place(a.key) - place(b.key))[0];
  const putOff = (key: string) => setLater((keys) => [...keys.filter((k) => k !== key), key]);

  return (
    <>
      <Button
        onClick={() => {
          setStarted(remaining);
          setOpen(true);
        }}
        size="sm"
        variant="outline"
      >
        Categorize
        <span className="tabular-nums text-muted-foreground">{remaining}</span>
      </Button>
      <ActionDialog
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            setLast(null);
            setLater([]);
          }
        }}
        open={open}
        title="Categorize"
      >
        <div className="mt-3">
          <Meter
            label={`${remaining} to go`}
            percent={(sorted / Math.max(started, remaining, 1)) * 100}
            valueLabel={`${sorted} done`}
          />
        </div>
        {last ? (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-muted py-1.5 pr-1.5 pl-4 text-sm">
            {/* A long merchant name gives way; where it went always shows. */}
            <p className="flex min-w-0" role="status">
              <span className="truncate">{last.from}</span>
              <span className="shrink-0 whitespace-pre"> → {last.to}</span>
            </p>
            <Button
              disabled={isPending}
              onClick={() =>
                undo(last.filed, () => {
                  setLater((keys) => keys.filter((key) => key !== last.key));
                  setLast(null);
                })
              }
              size="sm"
              type="button"
              variant="ghost"
            >
              Undo
            </Button>
          </div>
        ) : null}
        {current ? (
          <MerchantCard
            categories={categories}
            disabled={isPending || isFetching}
            group={current}
            key={`${current.key}:${current.transactions.length}`}
            onFile={(ids, category) =>
              file({ ids, categoryId: category.id }, (filed) => {
                // Whatever was left unticked waits its turn behind everyone else.
                if (ids.length < current.transactions.length) putOff(current.key);
                setLast({
                  filed,
                  key: current.key,
                  from: `${ids.length} from ${current.name}`,
                  to: category.name,
                });
              })
            }
            onSkip={() => {
              setLast(null);
              putOff(current.key);
            }}
          />
        ) : (
          <p className="mt-6 mb-2 text-center text-lg font-medium">All done</p>
        )}
        {error ? (
          <p className="mt-3 text-sm text-destructive-text" role="alert">
            {error.message}
          </p>
        ) : null}
      </ActionDialog>
    </>
  );
}
