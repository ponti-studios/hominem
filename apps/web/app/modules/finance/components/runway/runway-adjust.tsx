import { AlertTriangle, Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';

import { SelectField } from '~/components/design';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { cn } from '~/lib/utils';
import type { RunwayTone } from '~/modules/finance/lib/runway';
import type { loadRunway } from '~/modules/finance/lib/runway.server';

type Settings = NonNullable<Awaited<ReturnType<typeof loadRunway>>['settings']>;
type Budget = Settings['budgets'][number];

const TONE_CLASS: Record<RunwayTone, string> = {
  ok: 'text-foreground',
  warning: 'text-warning-text',
  danger: 'text-destructive-text',
};

const QUICK_AMOUNTS = [500, 1000, 5000, 10000];

function currencySymbol(code: string | null) {
  if (!code) return '';
  const part = new Intl.NumberFormat('en-US', { style: 'currency', currency: code })
    .formatToParts(0)
    .find((p) => p.type === 'currency');
  return part?.value ?? '';
}

function chipLabel(symbol: string, amount: number) {
  return `${symbol}${amount >= 1000 ? `${amount / 1000}k` : amount}`;
}

const rowClass = 'flex h-12 items-center justify-between gap-3 px-3.5';

/** One cap: tap the amount to change it, it saves when you leave the field. */
function CapRow({ budget }: { budget: Budget }) {
  const fetcher = useFetcher();
  return (
    <li className={cn(rowClass, 'border-t border-border/60')}>
      <span className="min-w-0 truncate text-[15px] text-foreground">{budget.category}</span>
      <div className="flex shrink-0 items-center gap-1">
        <input
          aria-label={`${budget.category} cap`}
          className="w-20 rounded-md bg-transparent px-1 py-1 text-right text-[15px] text-muted-foreground tabular-nums outline-none focus:bg-background focus:text-foreground"
          defaultValue={budget.amount}
          inputMode="decimal"
          onBlur={(event) => {
            const amount = Number(event.currentTarget.value);
            if (!Number.isFinite(amount) || amount < 0 || amount === budget.amount) return;
            fetcher.submit(
              {
                intent: 'budget',
                categoryId: budget.categoryId,
                currencyCode: budget.currencyCode,
                amount: String(amount),
              },
              { method: 'post' },
            );
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
        <span className="text-[13px] text-muted-foreground">/ mo</span>
        <Button
          aria-label={`Remove ${budget.category} cap`}
          onClick={() =>
            fetcher.submit({ intent: 'remove-budget', budgetId: budget.id }, { method: 'post' })
          }
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <X aria-hidden />
        </Button>
      </div>
    </li>
  );
}

/** A new cap: pick a category, type an amount. Closes itself once it saves. */
function AddCapRow({ settings, onDone }: { settings: Settings; onDone: () => void }) {
  const fetcher = useFetcher();
  const saved = typeof fetcher.data === 'object' && fetcher.data !== null && 'ok' in fetcher.data;
  useEffect(() => {
    if (saved) onDone();
  }, [saved, onDone]);
  const error = (() => {
    const body: unknown = fetcher.data;
    if (typeof body !== 'object' || body === null || !('error' in body)) return '';
    const value = Reflect.get(body, 'error');
    return typeof value === 'string' ? value : '';
  })();
  return (
    <div className="px-3.5 py-2.5">
      <fetcher.Form className="flex items-center gap-2" method="post">
        <input name="intent" type="hidden" value="budget" />
        <input name="currencyCode" type="hidden" value={settings.currencyCode ?? ''} />
        <SelectField
          className="min-w-0 flex-1"
          controlClassName="rounded-tl-lg !font-sans"
          label="Category"
          labelHidden
          name="categoryId"
          options={settings.categories.map((category) => ({
            value: category.id,
            label: category.name,
          }))}
          placeholder="Category"
          required
        />
        <input
          aria-label="Monthly cap"
          className="h-10 w-20 rounded-lg bg-background px-2 text-right text-[15px] tabular-nums outline-none placeholder:text-muted-foreground/50 focus-visible:ring-1 focus-visible:ring-ring"
          inputMode="decimal"
          name="amount"
          pattern="[0-9]*[.]?[0-9]*"
          placeholder="0"
          required
        />
        <Button disabled={fetcher.state !== 'idle'} size="sm" type="submit">
          Add
        </Button>
      </fetcher.Form>
      {error ? (
        <p className="pt-2 text-sm text-destructive-text" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: Settings;
  warnings: string[];
  spend: string;
  onSpendChange: (value: string) => void;
  /** What the card shows right now, so the answer is visible behind the overlay. */
  preview: { months: string; lost: string | null; tone: RunwayTone };
};

/** Everything that bends the forecast: a purchase, the currency, the monthly caps. */
export function RunwayAdjust({
  open,
  onOpenChange,
  settings,
  warnings,
  spend,
  onSpendChange,
  preview,
}: Props) {
  const fetcher = useFetcher();
  const [adding, setAdding] = useState(false);
  const symbol = currencySymbol(settings.currencyCode);
  const caps = settings.budgets.filter((budget) => budget.currencyCode === settings.currencyCode);
  const excluded = settings.currencyCode
    ? settings.currencies.filter((code) => code !== settings.currencyCode)
    : [];
  const otherWarnings = warnings.filter((warning) => !warning.startsWith('Only '));
  const error = (() => {
    const body: unknown = fetcher.data;
    if (typeof body !== 'object' || body === null || !('error' in body)) return '';
    const value = Reflect.get(body, 'error');
    return typeof value === 'string' ? value : '';
  })();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] gap-0 overflow-y-auto rounded-3xl p-5 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Adjust</DialogTitle>
        </DialogHeader>

        <div className="pt-4 pb-1 text-center">
          <div className="flex items-baseline justify-center gap-1">
            {symbol ? <span className="text-3xl text-muted-foreground">{symbol}</span> : null}
            <input
              aria-label="Spend"
              autoFocus
              className="field-sizing-content max-w-[12ch] min-w-[1ch] bg-transparent text-center text-5xl font-semibold tabular-nums outline-none placeholder:text-muted-foreground/50"
              inputMode="numeric"
              onChange={(event) => onSpendChange(event.target.value.replace(/\D/g, ''))}
              placeholder="0"
              style={{ letterSpacing: '-0.02em' }}
              value={spend ? Number(spend).toLocaleString('en-US') : ''}
            />
          </div>
          <p className="text-xs text-muted-foreground">spend</p>
        </div>

        <div className="mt-3 flex justify-center gap-2">
          {QUICK_AMOUNTS.map((amount) => (
            <Button
              className="rounded-full"
              key={amount}
              onClick={() => onSpendChange(String(amount))}
              size="sm"
              type="button"
              variant="outline"
            >
              {chipLabel(symbol, amount)}
            </Button>
          ))}
        </div>

        <p
          aria-live="polite"
          className={cn(
            'mt-4 flex items-center justify-center gap-2.5 rounded-xl bg-muted p-3',
            TONE_CLASS[preview.tone],
          )}
        >
          <span className="text-3xl leading-none font-semibold tabular-nums">{preview.months}</span>
          <span className="text-[15px] text-muted-foreground">months</span>
          {preview.lost ? (
            <span className="rounded-lg bg-destructive/10 px-2 py-0.5 text-[13px] font-medium text-destructive-text">
              {preview.lost}
            </span>
          ) : null}
        </p>

        <div className="mt-4 overflow-hidden rounded-xl bg-muted">
          <div className={rowClass}>
            <span className="text-[15px] text-foreground">Currency</span>
            <div
              aria-label="Forecast currency"
              className="inline-flex rounded-full bg-card p-0.5"
              role="group"
            >
              {settings.currencies.map((code) => {
                const selected = code === settings.currencyCode;
                return (
                  <button
                    aria-pressed={selected}
                    className={cn(
                      'rounded-full px-3 py-1 text-[13px] font-medium transition-colors',
                      selected
                        ? 'bg-foreground text-background'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                    key={code}
                    onClick={() =>
                      fetcher.submit({ intent: 'currency', currencyCode: code }, { method: 'post' })
                    }
                    type="button"
                  >
                    {code}
                  </button>
                );
              })}
            </div>
          </div>

          {caps.length > 0 ? (
            <ul>
              {caps.map((budget) => (
                <CapRow budget={budget} key={budget.id} />
              ))}
            </ul>
          ) : null}

          <div className="border-t border-border/60">
            {adding ? (
              <AddCapRow onDone={() => setAdding(false)} settings={settings} />
            ) : (
              <button
                className={cn(rowClass, 'w-full justify-start text-[15px] text-muted-foreground')}
                disabled={!settings.currencyCode}
                onClick={() => setAdding(true)}
                type="button"
              >
                <Plus aria-hidden className="size-4" />
                Add cap
              </button>
            )}
          </div>
        </div>

        {excluded.length > 0 || otherWarnings.length > 0 ? (
          <p className="mt-3 flex items-center gap-1.5 text-xs text-warning-text" role="status">
            <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
            {[
              ...(excluded.length > 0 ? [`${excluded.join(', ')} excluded`] : []),
              ...otherWarnings,
            ].join(' · ')}
          </p>
        ) : null}
        {error ? (
          <p className="mt-3 text-sm text-destructive-text" role="alert">
            {error}
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
