import { Plus, SlidersHorizontal } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';

import {
  ActionDialog,
  List,
  ListHeader,
  PageHeader,
  ResultPanel,
  SectionCard,
  SelectField,
  SettingsList,
  SettingsRow,
  type Tone,
} from '~/components/design';
import { Button } from '~/components/ui/button';
import { cleanAmount, groupAmount } from '~/lib/amount';
import { CashLine } from '~/modules/finance/components/planner/cash-line';
import { PlanItemDialog } from '~/modules/finance/components/planner/plan-item-dialog';
import { DayHeading } from '~/modules/finance/components/transactions/day-heading';
import { FinanceTransaction } from '~/modules/finance/components/transactions/finance-transaction';
import {
  useAffordabilityContext,
  useSaveAffordabilityCurrency,
} from '~/modules/finance/hooks/use-affordability';
import { currencySymbol, formatCurrency } from '~/modules/finance/lib/number.utils';
import {
  lowestPoint,
  projectCash,
  type LowPoint,
  type PlanItem,
  type PlanRepeat,
} from '~/modules/finance/lib/plan';
import { clearPlan, loadPlan, savePlan } from '~/modules/finance/lib/plan-storage';
import { shortDate } from '~/modules/finance/lib/transfers';

type Assumptions = { cash?: string; reserve?: string };

const REPEAT_NOTE: Record<PlanRepeat, string | undefined> = {
  once: undefined,
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  monthly: 'Monthly',
};

let nextItemId = 0;

/** First of next month: where a monthly paycheck most likely lands. */
function firstOfNextMonth(today: string): string {
  const [year = 1970, month = 1] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
}

function parse(value: string | undefined, fallback: number | null): number | null {
  if (value === undefined || value.trim() === '') return fallback;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : fallback;
}

function toneFor(low: LowPoint, reserve: number): Tone {
  if (low.amount < 0) return 'danger';
  return reserve > 0 && low.amount < reserve ? 'warning' : 'ok';
}

/** The answer: how low cash gets, and when. It stays on screen while you edit rows below. */
function LowPointPanel({
  low,
  tone,
  currencyCode,
}: {
  low: LowPoint;
  tone: Tone;
  currencyCode: string;
}) {
  return (
    <ResultPanel className="sticky top-2 z-10 shadow-sm">
      <ResultPanel.Value tone={tone}>{formatCurrency(low.amount, currencyCode)}</ResultPanel.Value>
      <ResultPanel.Label>
        {low.day === 0 ? 'low today' : `low on ${shortDate(low.date)}`}
      </ResultPanel.Label>
    </ResultPanel>
  );
}

/** A row in Assumptions: a label and a number that looks like a number you can change. */
function MoneyRow({
  label,
  symbol,
  value,
  onChange,
}: {
  label: string;
  symbol: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <SettingsRow label={label}>
      <span className="flex items-baseline gap-0.5 text-[15px] tabular-nums">
        <span aria-hidden className="text-muted-foreground">
          {symbol}
        </span>
        <input
          aria-label={label}
          className="w-24 rounded-md bg-transparent px-1 py-1 text-right text-foreground outline-none focus:bg-background"
          inputMode="decimal"
          onChange={(event) =>
            onChange(cleanAmount(event.target.value.replace(/,/g, ''), { decimals: 2 }))
          }
          onFocus={(event) => event.currentTarget.select()}
          value={groupAmount(value)}
        />
      </span>
    </SettingsRow>
  );
}

export default function PlannerPage() {
  const contextQuery = useAffordabilityContext();
  const saveCurrency = useSaveAffordabilityCurrency();
  const [edited, setEdited] = useState<PlanItem[] | null>(null);
  const [editing, setEditing] = useState<PlanItem | 'new' | null>(null);
  const [assumptionsOpen, setAssumptionsOpen] = useState(false);
  const [assumptions, setAssumptions] = useState<Assumptions>({});
  const [lastDate, setLastDate] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);

  const context = contextQuery.data;
  const currencyCode = context?.currencyCode ?? null;
  const today = context?.asOfDate ?? '';
  const income = context?.monthlyIncome ?? null;
  const expenses = context?.monthlyExpenses ?? null;

  // Your usual income and spending start as two repeating rows, so every dollar on the line is a
  // row you can see, edit or split. The first edit makes the list yours.
  const starter = useMemo<PlanItem[]>(() => {
    if (!today) return [];
    return [
      ...(income === null || income <= 0
        ? []
        : [
            {
              id: 'plan-income',
              name: 'Income',
              amount: income,
              date: firstOfNextMonth(today),
              repeat: 'monthly' as const,
            },
          ]),
      ...(expenses === null || expenses <= 0
        ? []
        : [
            {
              id: 'plan-spending',
              name: 'Spending',
              amount: -Math.round(((expenses * 12) / 52) * 100) / 100,
              date: today,
              repeat: 'weekly' as const,
            },
          ]),
    ];
  }, [income, expenses, today]);
  const items = edited ?? starter;
  const change = (apply: (current: PlanItem[]) => PlanItem[]) =>
    setEdited((current) => apply(current ?? starter));

  // The plan is remembered on this device. It's read after the first render so the page the
  // server sent and the page the browser builds agree.
  useEffect(() => {
    const saved = loadPlan(window.localStorage);
    if (saved) {
      setEdited(saved.items);
      setAssumptions({
        ...(saved.cash === undefined ? {} : { cash: saved.cash }),
        ...(saved.reserve === undefined ? {} : { reserve: saved.reserve }),
      });
    }
    setRestored(true);
  }, []);
  useEffect(() => {
    if (!restored || edited === null) return;
    savePlan(window.localStorage, { items: edited, ...assumptions });
  }, [restored, edited, assumptions]);

  const cash = parse(assumptions.cash, context?.startingCash ?? null);
  const reserve = parse(assumptions.reserve, 0) ?? 0;

  const sorted = useMemo(() => [...items].sort((a, b) => a.date.localeCompare(b.date)), [items]);
  const points = useMemo(
    () => (cash === null ? null : projectCash({ cash, items, from: today })),
    [cash, items, today],
  );
  const low = points ? lowestPoint(points, today) : null;
  const tone = low ? toneFor(low, reserve) : 'ok';

  const save = (fields: Omit<PlanItem, 'id'>) => {
    if (editing && editing !== 'new') {
      const id = editing.id;
      change((current) => current.map((item) => (item.id === id ? { id, ...fields } : item)));
    } else {
      change((current) => [...current, { id: `plan-${nextItemId++}`, ...fields }]);
      setLastDate(fields.date);
    }
  };

  const startOver = () => {
    clearPlan(window.localStorage);
    setEdited(null);
    setAssumptions({});
    setLastDate(null);
    setAssumptionsOpen(false);
  };

  const symbol = currencySymbol(currencyCode);
  const cashText =
    assumptions.cash ?? (context?.startingCash == null ? '' : String(context.startingCash));
  const reserveText = assumptions.reserve ?? '0';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Planner"
        actions={
          <>
            <Button
              aria-label="Assumptions"
              onClick={() => setAssumptionsOpen(true)}
              size="icon"
              title="Assumptions"
              variant="outline"
            >
              <SlidersHorizontal aria-hidden className="size-4" />
            </Button>
            <Button
              disabled={!currencyCode || cash === null}
              onClick={() => setEditing('new')}
              size="sm"
              variant="outline"
            >
              <Plus aria-hidden className="size-4" />
              Add
            </Button>
          </>
        }
      />

      {contextQuery.isLoading ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading…
        </p>
      ) : contextQuery.isError ? (
        <div role="alert" className="space-y-3 text-sm">
          <p>{contextQuery.error.message || 'Couldn’t load your numbers.'}</p>
          <Button onClick={() => contextQuery.refetch()} type="button" variant="outline">
            Try again
          </Button>
        </div>
      ) : context && !currencyCode ? (
        <div className="max-w-xs">
          <SelectField
            label="Currency"
            name="currencyCode"
            onChange={(value) => saveCurrency.mutate({ currencyCode: value })}
            options={context.availableCurrencies.map((code) => ({ value: code, label: code }))}
            placeholder="Choose currency"
          />
        </div>
      ) : context && currencyCode ? (
        <>
          {low && points ? (
            <>
              <LowPointPanel currencyCode={currencyCode} low={low} tone={tone} />
              <CashLine
                currencyCode={currencyCode}
                from={today}
                low={{ day: low.day, tone }}
                points={points}
                reserve={reserve}
              />
            </>
          ) : (
            <ResultPanel>
              <ResultPanel.Label>Set your numbers</ResultPanel.Label>
            </ResultPanel>
          )}

          <SectionCard>
            <ListHeader count={items.length} title="Planned" />
            <List.Items ariaLabel="Planned transactions">
              {sorted.length === 0 ? (
                <li className="py-10 text-center text-sm text-muted-foreground">Nothing planned</li>
              ) : null}
              {sorted.map((item, index) => {
                const note =
                  item.repeat === 'once'
                    ? item.date < today
                      ? 'Already in your cash'
                      : undefined
                    : REPEAT_NOTE[item.repeat];
                return (
                  <Fragment key={item.id}>
                    {item.date !== sorted[index - 1]?.date ? <DayHeading date={item.date} /> : null}
                    <FinanceTransaction
                      {...(note ? { note } : {})}
                      onOpen={() => setEditing(item)}
                      transaction={{
                        amount: item.amount,
                        merchantName: item.name,
                        description: null,
                        categoryName: null,
                        currencyCode,
                        excluded: false,
                      }}
                    />
                  </Fragment>
                );
              })}
            </List.Items>
          </SectionCard>

          {editing ? (
            <PlanItemDialog
              currencyCode={currencyCode}
              defaultDate={lastDate ?? today}
              item={editing === 'new' ? null : editing}
              key={editing === 'new' ? 'new' : editing.id}
              onOpenChange={(open) => !open && setEditing(null)}
              onRemove={
                editing === 'new'
                  ? undefined
                  : () => change((current) => current.filter(({ id }) => id !== editing.id))
              }
              onSave={save}
              open
              today={today}
            />
          ) : null}

          <ActionDialog
            onOpenChange={setAssumptionsOpen}
            open={assumptionsOpen}
            title="Assumptions"
          >
            <SettingsList className="mt-4">
              <MoneyRow
                label="Cash today"
                onChange={(value) => setAssumptions((current) => ({ ...current, cash: value }))}
                symbol={symbol}
                value={cashText}
              />
              <MoneyRow
                label="Keep at least"
                onChange={(value) => setAssumptions((current) => ({ ...current, reserve: value }))}
                symbol={symbol}
                value={reserveText}
              />
            </SettingsList>
            <Button
              className="mt-4 h-11 w-full rounded-xl text-[15px]"
              onClick={startOver}
              type="button"
              variant="ghost"
            >
              Start over
            </Button>
          </ActionDialog>
        </>
      ) : null}
    </div>
  );
}
