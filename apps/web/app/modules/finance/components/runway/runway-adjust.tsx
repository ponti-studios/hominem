import { type Tone, ResultPanel } from '@ponti-studios/ui/feedback';
import { AmountField, QuickPicks, SelectField } from '@ponti-studios/ui/forms';
import { SettingsAction, SettingsList, SettingsRow } from '@ponti-studios/ui/layout';
import { ActionDialog } from '@ponti-studios/ui/overlays';
import { FilterTabs } from '@ponti-studios/ui/primitives';
import { AlertTriangle, Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';

import { Button } from '~/components/ui/button';
import { currencySymbol } from '~/modules/finance/lib/number.utils';
import type { loadRunway } from '~/modules/finance/lib/runway.server';

type Settings = NonNullable<Awaited<ReturnType<typeof loadRunway>>['settings']>;
type Budget = Settings['budgets'][number];

const QUICK_AMOUNTS = [500, 1000, 5000, 10000];

function chipLabel(symbol: string, amount: number) {
  return `${symbol}${amount >= 1000 ? `${amount / 1000}k` : amount}`;
}

function errorFrom(data: unknown): string {
  if (typeof data !== 'object' || data === null || !('error' in data)) return '';
  const value = Reflect.get(data, 'error');
  return typeof value === 'string' ? value : '';
}

/** One cap: tap the amount to change it, it saves when you leave the field. */
function CapRow({ budget }: { budget: Budget }) {
  const fetcher = useFetcher();
  return (
    <SettingsRow label={budget.category}>
      <div className="flex shrink-0 items-center gap-1">
        <input
          aria-label={`${budget.category} cap`}
          className="w-20 rounded-md bg-transparent px-1 py-1 text-right text-[15px] text-muted-foreground tabular-nums outline-none focus:bg-background focus:text-foreground"
          defaultValue={budget.amount}
          inputMode="decimal"
          onBlur={(event) => {
            const raw = event.currentTarget.value.trim();
            if (!raw) return;
            const amount = Number(raw);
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
    </SettingsRow>
  );
}

/** A new cap: pick a category, type an amount. Closes itself once it saves. */
function AddCapRow({ settings, onDone }: { settings: Settings; onDone: () => void }) {
  const fetcher = useFetcher();
  const saved = typeof fetcher.data === 'object' && fetcher.data !== null && 'ok' in fetcher.data;
  useEffect(() => {
    if (saved) onDone();
  }, [saved, onDone]);
  const error = errorFrom(fetcher.data);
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
  preview: { months: string; tone: Tone };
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
  const notes = [
    ...(excluded.length > 0 ? [`${excluded.join(', ')} excluded`] : []),
    ...otherWarnings,
  ];
  const error = errorFrom(fetcher.data);

  return (
    <ActionDialog onOpenChange={onOpenChange} open={open} title="Adjust">
      <AmountField
        autoFocus
        ariaLabel="Spend"
        caption="spend"
        className="pt-4 pb-1"
        onChange={onSpendChange}
        symbol={symbol}
        value={spend}
      />

      <QuickPicks
        className="mt-3"
        onPick={onSpendChange}
        options={QUICK_AMOUNTS.map((amount) => ({
          label: chipLabel(symbol, amount),
          value: String(amount),
        }))}
      />

      <ResultPanel className="mt-4">
        <ResultPanel.Value tone={preview.tone}>{preview.months}</ResultPanel.Value>
        <ResultPanel.Label>months</ResultPanel.Label>
      </ResultPanel>

      <SettingsList className="mt-4">
        <SettingsRow label="Currency">
          <FilterTabs
            ariaLabel="Forecast currency"
            onChange={(currencyCode) =>
              fetcher.submit({ intent: 'currency', currencyCode }, { method: 'post' })
            }
            options={settings.currencies.map((code) => ({ value: code, label: code }))}
            surface="inset"
            value={settings.currencyCode ?? ''}
          />
        </SettingsRow>
        {caps.map((budget) => (
          <CapRow budget={budget} key={budget.id} />
        ))}
        {adding ? (
          <AddCapRow onDone={() => setAdding(false)} settings={settings} />
        ) : (
          <SettingsAction
            disabled={!settings.currencyCode}
            icon={<Plus aria-hidden className="size-4" />}
            onClick={() => setAdding(true)}
          >
            Add cap
          </SettingsAction>
        )}
      </SettingsList>

      {notes.length > 0 ? (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-warning-text" role="status">
          <AlertTriangle aria-hidden className="size-3.5 shrink-0" />
          {notes.join(' · ')}
        </p>
      ) : null}
      {error ? (
        <p className="mt-3 text-sm text-destructive-text" role="alert">
          {error}
        </p>
      ) : null}
    </ActionDialog>
  );
}
