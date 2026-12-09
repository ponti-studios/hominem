import { Plus, SlidersHorizontal } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';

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
} from '~/components/design';
import { Button } from '~/components/ui/button';
import { CashLine } from '~/modules/finance/components/planner/cash-line';
import { PlanItemDialog } from '~/modules/finance/components/planner/plan-item-dialog';
import { DayHeading } from '~/modules/finance/components/transactions/day-heading';
import { FinanceTransaction } from '~/modules/finance/components/transactions/finance-transaction';
import {
  useAffordabilityContext,
  useSaveAffordabilityCurrency,
} from '~/modules/finance/hooks/use-affordability';
import {
  dayIndex,
  planVerdict,
  projectCash,
  type PlanItem,
  type PlanRepeat,
  type PlanVerdict,
} from '~/modules/finance/lib/plan';
import { shortDate } from '~/modules/finance/lib/transfers';

type Assumptions = { cash?: string; reserve?: string };

const REPEAT_NOTE: Record<PlanRepeat, string | undefined> = {
  once: undefined,
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  monthly: 'Monthly',
};

/** First of next month: where a monthly paycheck most likely lands. */
function firstOfNextMonth(today: string): string {
  const [year = 1970, month = 1] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
}

let nextItemId = 0;

function parse(value: string | undefined, fallback: number | null): number | null {
  if (value === undefined || value.trim() === '') return fallback;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : fallback;
}

function Verdict({ verdict }: { verdict: PlanVerdict }) {
  if (verdict.kind === 'clear') {
    return (
      <ResultPanel>
        <ResultPanel.Value tone="ok">Clear</ResultPanel.Value>
        <ResultPanel.Label>above reserve</ResultPanel.Label>
      </ResultPanel>
    );
  }
  return (
    <ResultPanel>
      <ResultPanel.Value tone={verdict.kind === 'out' ? 'danger' : 'warning'}>
        {shortDate(verdict.date)}
      </ResultPanel.Value>
      <ResultPanel.Label>
        {verdict.kind === 'out' ? 'runs out' : 'dips below reserve'}
      </ResultPanel.Label>
    </ResultPanel>
  );
}

/** One right-aligned number in a settings row; empty means "use the default". */
function NumberRow({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  return (
    <SettingsRow label={label}>
      <input
        aria-label={label}
        className="w-28 rounded-md bg-transparent px-1 py-1 text-right text-[15px] text-muted-foreground tabular-nums outline-none focus:bg-background focus:text-foreground"
        inputMode="decimal"
        onChange={(event) => onChange(event.target.value.replace(/[^\d.]/g, ''))}
        placeholder={placeholder}
        value={value}
      />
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

  const cash = parse(assumptions.cash, context?.startingCash ?? null);
  const reserve = parse(assumptions.reserve, expenses === null ? null : expenses * 3) ?? 0;
  const ready = cash !== null;

  const sorted = useMemo(() => [...items].sort((a, b) => a.date.localeCompare(b.date)), [items]);
  const points = useMemo(
    () => (cash === null ? null : projectCash({ cash, items, from: today })),
    [cash, items, today],
  );
  const verdict = points ? planVerdict(points, reserve, today) : null;
  const marker =
    verdict && verdict.kind !== 'clear'
      ? {
          day: dayIndex(today, verdict.date),
          tone: verdict.kind === 'out' ? ('danger' as const) : ('warning' as const),
        }
      : null;

  const save = (fields: Omit<PlanItem, 'id'>) => {
    if (editing && editing !== 'new') {
      const id = editing.id;
      change((current) => current.map((item) => (item.id === id ? { id, ...fields } : item)));
    } else {
      change((current) => [...current, { id: `plan-${nextItemId++}`, ...fields }]);
    }
  };

  const assumptionRow = (key: keyof Assumptions, label: string, fallback: number | null) => (
    <NumberRow
      label={label}
      onChange={(value) => setAssumptions((current) => ({ ...current, [key]: value }))}
      placeholder={fallback === null ? '0' : String(Math.round(fallback))}
      value={assumptions[key] ?? ''}
    />
  );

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
              disabled={!currencyCode || !ready}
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
          {verdict && points ? (
            <>
              <Verdict verdict={verdict} />
              <CashLine from={today} marker={marker} points={points} reserve={reserve} />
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
              {sorted.map((item, index) => (
                <Fragment key={item.id}>
                  {item.date !== sorted[index - 1]?.date ? <DayHeading date={item.date} /> : null}
                  <FinanceTransaction
                    {...(REPEAT_NOTE[item.repeat] ? { note: REPEAT_NOTE[item.repeat] } : {})}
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
              ))}
            </List.Items>
          </SectionCard>

          {editing ? (
            <PlanItemDialog
              currencyCode={currencyCode}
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
              {assumptionRow('cash', 'Cash', context.startingCash)}
              {assumptionRow('reserve', 'Reserve', expenses === null ? null : expenses * 3)}
            </SettingsList>
          </ActionDialog>
        </>
      ) : null}
    </div>
  );
}
