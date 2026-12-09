import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';

import { SectionCard, Stat } from '~/components/design';
import { ProgressBar } from '~/components/design/progress-bar';
import { Button } from '~/components/ui/button';
import { RunwayAdjust } from '~/modules/finance/components/runway/runway-adjust';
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
type Live = NonNullable<Loaded['live']>;
type RunwayCardProps = {
  /** Only what the card reads, so it's easy to hand a fixture. */
  live: Pick<
    Live,
    | 'currencyCode'
    | 'startingCash'
    | 'weeklyRecurringOutflow'
    | 'weeklyVariableAllowance'
    | 'asOfDate'
    | 'warnings'
  >;
  settings: NonNullable<Loaded['settings']>;
};

const TONE_CLASS = {
  ok: 'text-foreground',
  warning: 'text-warning-text',
  danger: 'text-destructive-text',
} as const;

const TICKS = [0, RUNWAY_DANGER_MONTHS, RUNWAY_WARNING_MONTHS, RUNWAY_SCALE_MONTHS];

export function RunwayCard({ live, settings }: RunwayCardProps) {
  const [adjusting, setAdjusting] = useState(false);
  const [spendText, setSpendText] = useState('');

  const currencyCode = live.currencyCode;
  // Until a forecast currency is chosen, ledger amounts aren't in any currency.
  const money = (amount: number) => (currencyCode ? formatCurrency(amount, currencyCode) : '—');

  const weeklyBurn = live.weeklyRecurringOutflow + live.weeklyVariableAllowance;
  const burn = monthlyBurn(weeklyBurn);
  const base = runwayMonths(live.startingCash, burn);
  const spend = Number(spendText);
  const months = monthsAfterSpending(live.startingCash, burn, spend);
  // No forecast currency means no cash and no burn were loaded. That's "unknown", not "0" or "∞".
  const ready = currencyCode !== null;
  const lost = ready ? lostMonthsLabel(base, months) : null;
  const tone = ready ? runwayTone(months) : 'ok';
  const headline = ready ? monthsLabel(months) : '—';
  const needsSetup = !currencyCode || live.warnings.length > 0;

  return (
    <>
      <SectionCard>
        <div className="flex flex-col gap-3 p-4 sm:p-5">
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

          <p className={`flex flex-wrap items-baseline gap-x-3 gap-y-1 ${TONE_CLASS[tone]}`}>
            <span
              aria-live="polite"
              className="text-6xl leading-none font-semibold tabular-nums"
              style={{ letterSpacing: '-0.03em' }}
            >
              {headline}
            </span>
            <span className="text-xl text-muted-foreground">months</span>
            <span className="ml-auto flex items-center gap-2 text-[15px] text-muted-foreground">
              {lost ? (
                <span className="rounded-md bg-destructive/10 px-2 py-0.5 text-[13px] font-medium text-destructive-text">
                  {lost} mo
                </span>
              ) : null}
              {ready ? runOutLabel(live.asOfDate, months) : null}
            </span>
          </p>

          <div>
            <ProgressBar
              value={!ready ? 0 : months === null ? RUNWAY_SCALE_MONTHS : months}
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
        </div>
      </SectionCard>

      <RunwayAdjust
        open={adjusting}
        onOpenChange={setAdjusting}
        settings={settings}
        warnings={live.warnings}
        spend={spendText}
        onSpendChange={setSpendText}
        preview={{ months: headline, lost, tone }}
      />
    </>
  );
}
