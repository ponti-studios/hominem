import { AlertTriangle, X } from 'lucide-react';
import { useFetcher } from 'react-router';

import { FilterTabs, SelectField } from '~/components/design';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { BudgetCapForm } from '~/modules/finance/components/finance/budget-cap-form';
import type { RunwayTone } from '~/modules/finance/lib/runway';
import type { loadRunway } from '~/modules/finance/lib/runway.server';

type Settings = NonNullable<Awaited<ReturnType<typeof loadRunway>>['settings']>;

const TONE_CLASS: Record<RunwayTone, string> = {
  ok: 'text-foreground',
  warning: 'text-warning-text',
  danger: 'text-destructive-text',
};

function Label({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground uppercase">
      {children}
    </p>
  );
}

function currencySymbol(code: string | null) {
  if (!code) return '';
  const part = new Intl.NumberFormat('en-US', { style: 'currency', currency: code })
    .formatToParts(0)
    .find((p) => p.type === 'currency');
  return part?.value ?? '';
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
  const symbol = currencySymbol(settings.currencyCode);
  const caps = settings.budgets.filter((budget) => budget.currencyCode === settings.currencyCode);
  const error = (() => {
    const body: unknown = fetcher.data;
    if (typeof body !== 'object' || body === null || !('error' in body)) return '';
    const value = Reflect.get(body, 'error');
    return typeof value === 'string' ? value : '';
  })();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] gap-5 overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Adjust</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          <Label>Spend</Label>
          <div className="relative">
            {symbol ? (
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xl text-muted-foreground">
                {symbol}
              </span>
            ) : null}
            <Input
              autoFocus
              type="number"
              inputMode="decimal"
              min={0}
              step={100}
              placeholder="0"
              aria-label="Spend"
              value={spend}
              onChange={(event) => onSpendChange(event.target.value)}
              className={symbol ? 'h-12 pl-8 text-xl' : 'h-12 text-xl'}
            />
          </div>
          <p aria-live="polite" className={`flex items-baseline gap-2 ${TONE_CLASS[preview.tone]}`}>
            <span className="text-3xl leading-none font-semibold tabular-nums">
              {preview.months}
            </span>
            <span className="text-sm text-muted-foreground">months</span>
            {preview.lost ? (
              <span className="rounded-md bg-destructive/10 px-2 py-0.5 text-[13px] font-medium text-destructive-text">
                {preview.lost} mo
              </span>
            ) : null}
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <Label>Currency</Label>
          <div className="flex flex-wrap items-center gap-3">
            <FilterTabs
              ariaLabel="Forecast currency"
              options={settings.currencies.map((code) => ({ value: code, label: code }))}
              value={settings.currencyCode ?? ''}
              onChange={(currencyCode) =>
                fetcher.submit({ intent: 'currency', currencyCode }, { method: 'post' })
              }
            />
            {warnings.length > 0 ? (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 text-[13px] text-warning-text"
              >
                <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
                {warnings.join(' ')}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Label>Caps / mo</Label>
          <div className="flex flex-col">
            {caps.map((budget) => (
              <div
                key={budget.id}
                className="flex items-center justify-between gap-2 border-t border-border py-2"
              >
                <span className="min-w-0 truncate text-sm text-foreground">{budget.category}</span>
                <div className="flex shrink-0 items-center gap-1">
                  <BudgetCapForm
                    layout="inline"
                    hiddenFields={{
                      categoryId: budget.categoryId,
                      currencyCode: budget.currencyCode,
                    }}
                    defaultAmount={budget.amount}
                    submitLabel="Save"
                  />
                  <fetcher.Form method="post">
                    <input type="hidden" name="intent" value="remove-budget" />
                    <input type="hidden" name="budgetId" value={budget.id} />
                    <Button
                      type="submit"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${budget.category} cap`}
                    >
                      <X aria-hidden />
                    </Button>
                  </fetcher.Form>
                </div>
              </div>
            ))}
            <div className="border-t border-border pt-3">
              <BudgetCapForm
                layout="inline"
                hiddenFields={{ currencyCode: settings.currencyCode ?? '' }}
                submitLabel="Add"
                disabled={!settings.currencyCode}
                leading={
                  <SelectField
                    label="Category"
                    labelHidden
                    name="categoryId"
                    required
                    placeholder="Category"
                    className="min-w-0 flex-1"
                    controlClassName="rounded-tl-lg"
                    options={settings.categories.map((category) => ({
                      value: category.id,
                      label: category.name,
                    }))}
                  />
                }
              />
            </div>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive-text">
              {error}
            </p>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
