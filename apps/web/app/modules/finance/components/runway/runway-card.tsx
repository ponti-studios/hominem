import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { useFetcher } from 'react-router';

import { SectionCard, SelectField, Stat } from '~/components/design';
import { ProgressBar } from '~/components/design/progress-bar';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { BudgetCapForm } from '~/modules/finance/components/finance/budget-cap-form';
import { formatCurrency } from '~/modules/finance/lib/number.utils';
import {
  RUNWAY_DANGER_MONTHS,
  RUNWAY_SCALE_MONTHS,
  RUNWAY_WARNING_MONTHS,
  lostMonthsLabel,
  monthlyBurn,
  monthsAfterSpending,
  monthsLabel,
  runOutLabel,
  runwayMonths,
  runwayTone,
} from '~/modules/finance/lib/runway';
import type { loadRunway } from '~/modules/finance/lib/runway.server';

type Loaded = Awaited<ReturnType<typeof loadRunway>>;
type RunwayCardProps = {
  live: NonNullable<Loaded['live']>;
  settings: NonNullable<Loaded['settings']>;
};

function getErrorMessage(body: unknown, fallback: string): string {
  if (typeof body !== 'object' || body === null) return fallback;
  if (!('error' in body)) return fallback;
  const error = Reflect.get(body, 'error');
  return typeof error === 'string' ? error : fallback;
}

const TONE_CLASS = {
  ok: 'text-foreground',
  warning: 'text-warning-text',
  danger: 'text-destructive-text',
} as const;

const TICKS = [0, RUNWAY_DANGER_MONTHS, RUNWAY_WARNING_MONTHS, RUNWAY_SCALE_MONTHS];

export function RunwayCard({ live, settings }: RunwayCardProps) {
  const [adjusting, setAdjusting] = useState(false);
  const [spendText, setSpendText] = useState('');
  const settingsFetcher = useFetcher();
  const settingsError = getErrorMessage(settingsFetcher.data, '');

  const currencyCode = live.currencyCode;
  // Until a forecast currency is chosen, ledger amounts aren't in any currency.
  const money = (amount: number) => (currencyCode ? formatCurrency(amount, currencyCode) : '—');

  const weeklyBurn = live.weeklyRecurringOutflow + live.weeklyVariableAllowance;
  const burn = monthlyBurn(weeklyBurn);
  const base = runwayMonths(live.startingCash, burn);
  const spend = Number(spendText);
  const months = monthsAfterSpending(live.startingCash, burn, spend);
  const lost = lostMonthsLabel(base, months);
  const tone = runwayTone(months);
  const needsSetup = !currencyCode || live.warnings.length > 0;

  return (
    <>
      <SectionCard>
        <div className="flex flex-col gap-6 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold text-foreground">Runway</h2>
            <Button variant="outline" size="sm" onClick={() => setAdjusting(true)}>
              <SlidersHorizontal aria-hidden className="size-4" />
              Adjust
              {needsSetup ? (
                <span
                  aria-label="Needs attention"
                  className="size-2 rounded-full bg-warning-text"
                />
              ) : null}
            </Button>
          </div>

          <div>
            <p className={`flex items-baseline gap-3 ${TONE_CLASS[tone]}`}>
              <span
                aria-live="polite"
                className="text-7xl leading-none font-semibold tabular-nums"
                style={{ letterSpacing: '-0.03em' }}
              >
                {monthsLabel(months)}
              </span>
              <span className="text-2xl text-muted-foreground">months</span>
            </p>
            <p className="mt-2 flex h-6 items-center gap-2 text-[15px] text-muted-foreground">
              {runOutLabel(live.asOfDate, months)}
              {lost ? (
                <span className="rounded-md bg-destructive/10 px-2 py-0.5 text-[13px] font-medium text-destructive-text">
                  {lost} mo
                </span>
              ) : null}
            </p>
          </div>

          <div>
            <ProgressBar
              value={months === null ? RUNWAY_SCALE_MONTHS : months}
              max={RUNWAY_SCALE_MONTHS}
              label="Months of runway"
              className="h-3.5"
            />
            <div className="relative mt-1 h-4 text-[11px] text-muted-foreground" aria-hidden>
              {TICKS.map((tick) => (
                <span
                  key={tick}
                  className="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full"
                  style={{ left: `${(tick / RUNWAY_SCALE_MONTHS) * 100}%` }}
                >
                  {tick === 0 ? 'now' : `${tick}m`}
                </span>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Stat label="Cash" value={money(live.startingCash)} />
            <Stat label="Burn / mo" value={money(burn)} />
          </div>

          <label className="flex items-center gap-3">
            <span className="text-[13px] text-muted-foreground">Spend</span>
            <span className="relative flex-1">
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                step={100}
                placeholder="0"
                value={spendText}
                onChange={(event) => setSpendText(event.target.value)}
                aria-label="Spend"
              />
            </span>
          </label>
        </div>
      </SectionCard>

      <Dialog open={adjusting} onOpenChange={setAdjusting}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Adjust</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-5">
            <settingsFetcher.Form method="post" className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="intent" value="currency" />
              <SelectField
                label="Forecast currency"
                name="currencyCode"
                required
                defaultValue={settings.currencyCode ?? ''}
                placeholder="Choose currency"
                options={settings.currencies.map((code) => ({ value: code, label: code }))}
              />
              <Button type="submit" disabled={settingsFetcher.state !== 'idle'}>
                Save currency
              </Button>
            </settingsFetcher.Form>
            {live.warnings.map((warning) => (
              <p key={warning} className="text-sm text-warning-text">
                {warning}
              </p>
            ))}
            <div className="flex flex-col gap-2">
              <h3 className="text-sm font-medium text-foreground">Monthly category caps</h3>
              {settings.budgets
                .filter((budget) => budget.currencyCode === settings.currencyCode)
                .map((budget) => (
                  <div
                    key={budget.id}
                    className="flex items-center justify-between gap-3 border-t border-border py-2 text-sm"
                  >
                    <span className="text-foreground">
                      {budget.category} · {budget.currencyCode}
                    </span>
                    <div className="flex items-center gap-2">
                      <BudgetCapForm
                        layout="inline"
                        hiddenFields={{
                          categoryId: budget.categoryId,
                          currencyCode: budget.currencyCode,
                        }}
                        defaultAmount={budget.amount}
                        submitLabel="Save"
                      />
                      <settingsFetcher.Form method="post">
                        <input type="hidden" name="intent" value="remove-budget" />
                        <input type="hidden" name="budgetId" value={budget.id} />
                        <Button type="submit" variant="outline" size="sm">
                          Remove
                        </Button>
                      </settingsFetcher.Form>
                    </div>
                  </div>
                ))}
              <div className="border-t border-border pt-3">
                <BudgetCapForm
                  hiddenFields={{ currencyCode: settings.currencyCode ?? '' }}
                  submitLabel="Save cap"
                  disabled={!settings.currencyCode}
                  leading={
                    <SelectField
                      label="Category"
                      name="categoryId"
                      required
                      placeholder="Choose category"
                      options={settings.categories.map((category) => ({
                        value: category.id,
                        label: category.name,
                      }))}
                    />
                  }
                />
              </div>
              {settingsError && (
                <p role="alert" className="text-sm text-destructive-text">
                  {settingsError}
                </p>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
