import { List, ListHeader } from '@ponti-studios/ui/data-display';
import { type Tone, ResultPanel } from '@ponti-studios/ui/feedback';
import { FormSection, SelectField } from '@ponti-studios/ui/forms';
import { PageHeader, SectionCard } from '@ponti-studios/ui/layout';
import { ActionDialog } from '@ponti-studios/ui/overlays';
import { Plus, SlidersHorizontal } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';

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
type AffordabilityContextData = NonNullable<ReturnType<typeof useAffordabilityContext>['data']>;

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

/** Your usual income and spending start as two repeating rows, so every dollar on the line is a
 * row you can see, edit or split. The first edit makes the list yours. */
function starterPlan(today: string, income: number | null, expenses: number | null): PlanItem[] {
  if (!today) return [];
  const items: PlanItem[] = [];
  if (income !== null && income > 0) {
    items.push({
      id: 'plan-income',
      name: 'Income',
      amount: income,
      date: firstOfNextMonth(today),
      repeat: 'monthly',
    });
  }
  if (expenses !== null && expenses > 0) {
    items.push({
      id: 'plan-spending',
      name: 'Spending',
      amount: -Math.round(((expenses * 12) / 52) * 100) / 100,
      date: today,
      repeat: 'weekly',
    });
  }
  return items;
}

function assumptionsFromSaved(saved: NonNullable<ReturnType<typeof loadPlan>>): Assumptions {
  return {
    ...(saved.cash === undefined ? {} : { cash: saved.cash }),
    ...(saved.reserve === undefined ? {} : { reserve: saved.reserve }),
  };
}

function repeatNote(item: PlanItem, today: string): string | undefined {
  if (item.repeat !== 'once') return REPEAT_NOTE[item.repeat];
  return item.date < today ? 'Already in your cash' : undefined;
}

function startingCashText(context: AffordabilityContextData | undefined): string {
  if (!context || context.startingCash == null) return '';
  return String(context.startingCash);
}

function usePlanItems(context: AffordabilityContextData | undefined) {
  const [edited, setEdited] = useState<PlanItem[] | null>(null);
  const [assumptions, setAssumptions] = useState<Assumptions>({});
  const today = context?.asOfDate ?? '';
  const income = context?.monthlyIncome ?? null;
  const expenses = context?.monthlyExpenses ?? null;
  const starter = useMemo(() => starterPlan(today, income, expenses), [today, income, expenses]);
  const items = edited ?? starter;

  // The plan is remembered on this device. It's read after the first render so the page the
  // server sent and the page the browser builds agree.
  useEffect(() => {
    const saved = loadPlan(window.localStorage);
    if (!saved) return;
    setEdited(saved.items);
    setAssumptions(assumptionsFromSaved(saved));
  }, []);

  const change = (apply: (current: PlanItem[]) => PlanItem[]) => {
    const next = apply(edited ?? starter);
    setEdited(next);
    savePlan(window.localStorage, { items: next, ...assumptions });
  };

  const updateAssumptions = (patch: Partial<Assumptions>) => {
    const next = { ...assumptions, ...patch };
    setAssumptions(next);
    if (edited !== null) savePlan(window.localStorage, { items: edited, ...next });
  };

  const resetPlan = () => {
    clearPlan(window.localStorage);
    setEdited(null);
    setAssumptions({});
  };

  return { items, assumptions, change, updateAssumptions, resetPlan };
}

function usePlanMetrics(
  context: AffordabilityContextData | undefined,
  items: PlanItem[],
  assumptions: Assumptions,
) {
  const today = context?.asOfDate ?? '';
  const cash = parse(assumptions.cash, context?.startingCash ?? null);
  const reserve = parse(assumptions.reserve, 0) ?? 0;

  const sorted = useMemo(() => [...items].sort((a, b) => a.date.localeCompare(b.date)), [items]);
  const points = useMemo(
    () => (cash === null ? null : projectCash({ cash, items, from: today })),
    [cash, items, today],
  );
  const low = points ? lowestPoint(points, today) : null;
  const tone = low ? toneFor(low, reserve) : 'ok';

  return { cash, reserve, sorted, points, low, tone };
}

function usePlannerController() {
  const contextQuery = useAffordabilityContext();
  const saveCurrency = useSaveAffordabilityCurrency();
  const context = contextQuery.data;
  const currencyCode = context?.currencyCode ?? null;
  const today = context?.asOfDate ?? '';
  const { items, assumptions, change, updateAssumptions, resetPlan } = usePlanItems(context);
  const { cash, reserve, sorted, points, low, tone } = usePlanMetrics(context, items, assumptions);
  const [editing, setEditing] = useState<PlanItem | 'new' | null>(null);
  const [assumptionsOpen, setAssumptionsOpen] = useState(false);
  const [lastDate, setLastDate] = useState<string | null>(null);

  const saveItem = (fields: Omit<PlanItem, 'id'>) => {
    if (editing && editing !== 'new') {
      const id = editing.id;
      change((current) => current.map((item) => (item.id === id ? { id, ...fields } : item)));
      return;
    }
    change((current) => [...current, { id: `plan-${nextItemId++}`, ...fields }]);
    setLastDate(fields.date);
  };

  const removeItem = (id: string) => change((current) => current.filter((item) => item.id !== id));

  const startOver = () => {
    resetPlan();
    setLastDate(null);
    setAssumptionsOpen(false);
  };

  const symbol = currencySymbol(currencyCode);
  const cashText = assumptions.cash ?? startingCashText(context);
  const reserveText = assumptions.reserve ?? '0';

  return {
    contextQuery,
    saveCurrency,
    currencyCode,
    today,
    items,
    assumptions,
    cash,
    reserve,
    sorted,
    points,
    low,
    tone,
    editing,
    setEditing,
    assumptionsOpen,
    setAssumptionsOpen,
    lastDate,
    saveItem,
    removeItem,
    updateAssumptions,
    startOver,
    symbol,
    cashText,
    reserveText,
  };
}

type PlannerController = ReturnType<typeof usePlannerController>;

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

/** The number behind what was typed, commas and stray characters removed. */
function typedAmount(event: React.ChangeEvent<HTMLInputElement>) {
  return cleanAmount(event.target.value.replace(/,/g, ''), { decimals: 2 });
}

function PlannerHeader({
  canAdd,
  onOpenAssumptions,
  onAdd,
}: {
  canAdd: boolean;
  onOpenAssumptions: () => void;
  onAdd: () => void;
}) {
  return (
    <PageHeader
      title="Planner"
      actions={
        <>
          <Button
            aria-label="Assumptions"
            onClick={onOpenAssumptions}
            size="icon"
            title="Assumptions"
            variant="outline"
          >
            <SlidersHorizontal aria-hidden className="size-4" />
          </Button>
          <Button disabled={!canAdd} onClick={onAdd} size="sm" variant="outline">
            <Plus aria-hidden className="size-4" />
            Add
          </Button>
        </>
      }
    />
  );
}

function CurrencyPicker({
  context,
  onCurrencyChange,
}: {
  context: AffordabilityContextData;
  onCurrencyChange: (value: string) => void;
}) {
  return (
    <div className="max-w-xs">
      <SelectField
        label="Currency"
        name="currencyCode"
        onChange={onCurrencyChange}
        options={context.availableCurrencies.map((code) => ({ value: code, label: code }))}
        placeholder="Choose currency"
      />
    </div>
  );
}

function PlannerResults({
  currencyCode,
  low,
  points,
  reserve,
  today,
  tone,
}: {
  currencyCode: string;
  low: LowPoint | null;
  points: number[] | null;
  reserve: number;
  today: string;
  tone: Tone;
}) {
  if (low && points) {
    return (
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
    );
  }

  return (
    <ResultPanel>
      <ResultPanel.Label>Set your numbers</ResultPanel.Label>
    </ResultPanel>
  );
}

function PlannedRow({
  item,
  previousDate,
  currencyCode,
  today,
  onEdit,
}: {
  item: PlanItem;
  previousDate: string | undefined;
  currencyCode: string;
  today: string;
  onEdit: (item: PlanItem) => void;
}) {
  const note = repeatNote(item, today);

  return (
    <Fragment>
      {item.date !== previousDate ? <DayHeading date={item.date} /> : null}
      <FinanceTransaction
        {...(note ? { note } : {})}
        onOpen={() => onEdit(item)}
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
}

function PlannedList({
  items,
  sorted,
  currencyCode,
  today,
  onEdit,
}: {
  items: PlanItem[];
  sorted: PlanItem[];
  currencyCode: string;
  today: string;
  onEdit: (item: PlanItem) => void;
}) {
  return (
    <SectionCard>
      <ListHeader count={items.length} title="Planned" />
      <List.Items ariaLabel="Planned transactions">
        {sorted.length === 0 ? (
          <li className="py-10 text-center text-sm text-muted-foreground">Nothing planned</li>
        ) : null}
        {sorted.map((item, index) => (
          <PlannedRow
            key={item.id}
            currencyCode={currencyCode}
            item={item}
            previousDate={sorted[index - 1]?.date}
            today={today}
            onEdit={onEdit}
          />
        ))}
      </List.Items>
    </SectionCard>
  );
}

function PlanItemDialogHost({
  currencyCode,
  planner,
}: {
  currencyCode: string;
  planner: PlannerController;
}) {
  const { editing } = planner;
  if (!editing) return null;

  return (
    <PlanItemDialog
      currencyCode={currencyCode}
      defaultDate={planner.lastDate ?? planner.today}
      item={editing === 'new' ? null : editing}
      key={editing === 'new' ? 'new' : editing.id}
      onOpenChange={(open) => !open && planner.setEditing(null)}
      onRemove={editing === 'new' ? undefined : () => planner.removeItem(editing.id)}
      onSave={planner.saveItem}
      open
      today={planner.today}
    />
  );
}

function AssumptionsDialog({ planner }: { planner: PlannerController }) {
  const updateCash = (event: React.ChangeEvent<HTMLInputElement>) =>
    planner.updateAssumptions({ cash: typedAmount(event) });
  const updateReserve = (event: React.ChangeEvent<HTMLInputElement>) =>
    planner.updateAssumptions({ reserve: typedAmount(event) });

  return (
    <ActionDialog
      onOpenChange={planner.setAssumptionsOpen}
      open={planner.assumptionsOpen}
      title="Assumptions"
    >
      <FormSection className="mt-4">
        <FormSection.Input
          inputMode="decimal"
          label="Cash today"
          onChange={updateCash}
          onFocus={(event) => event.currentTarget.select()}
          symbol={planner.symbol}
          value={groupAmount(planner.cashText)}
        />
        <FormSection.Input
          inputMode="decimal"
          label="Keep at least"
          onChange={updateReserve}
          onFocus={(event) => event.currentTarget.select()}
          symbol={planner.symbol}
          value={groupAmount(planner.reserveText)}
        />
      </FormSection>
      <Button
        className="mt-4 h-11 w-full rounded-xl text-[15px]"
        onClick={planner.startOver}
        type="button"
        variant="ghost"
      >
        Start over
      </Button>
    </ActionDialog>
  );
}

function PlannerWorkspace({
  currencyCode,
  planner,
}: {
  currencyCode: string;
  planner: PlannerController;
}) {
  return (
    <>
      <PlannerResults
        currencyCode={currencyCode}
        low={planner.low}
        points={planner.points}
        reserve={planner.reserve}
        today={planner.today}
        tone={planner.tone}
      />
      <PlannedList
        currencyCode={currencyCode}
        items={planner.items}
        sorted={planner.sorted}
        today={planner.today}
        onEdit={planner.setEditing}
      />
      <PlanItemDialogHost currencyCode={currencyCode} planner={planner} />
      <AssumptionsDialog planner={planner} />
    </>
  );
}

function PlannerContent({ planner }: { planner: PlannerController }) {
  const { contextQuery } = planner;

  if (contextQuery.isLoading) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading…
      </p>
    );
  }

  if (contextQuery.isError) {
    return (
      <div role="alert" className="space-y-3 text-sm">
        <p>{contextQuery.error.message || 'Couldn’t load your numbers.'}</p>
        <Button onClick={() => contextQuery.refetch()} type="button" variant="outline">
          Try again
        </Button>
      </div>
    );
  }

  const context = planner.contextQuery.data;
  if (!context) return null;

  const currencyCode = planner.currencyCode;
  if (!currencyCode) {
    return (
      <CurrencyPicker
        context={context}
        onCurrencyChange={(value) => planner.saveCurrency.mutate({ currencyCode: value })}
      />
    );
  }

  return <PlannerWorkspace currencyCode={currencyCode} planner={planner} />;
}

export default function PlannerPage() {
  const planner = usePlannerController();

  return (
    <div className="space-y-6">
      <PlannerHeader
        canAdd={Boolean(planner.currencyCode) && planner.cash !== null}
        onOpenAssumptions={() => planner.setAssumptionsOpen(true)}
        onAdd={() => planner.setEditing('new')}
      />
      <PlannerContent planner={planner} />
    </div>
  );
}
