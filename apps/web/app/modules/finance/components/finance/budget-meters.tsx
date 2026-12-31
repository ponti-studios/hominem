import { Meter } from '@ponti-studios/ui/feedback';

import { useBudgets } from '~/modules/finance/hooks/use-budgets';
import { formatCurrency } from '~/modules/finance/lib/number.utils';

const cadenceLabels = new Map<string, string>([
  ['weekly', 'this week'],
  ['monthly', 'this month'],
  ['quarterly', 'this quarter'],
]);

export function BudgetMeters() {
  const { data, error } = useBudgets();
  if (error) {
    return <p className="mt-6 text-[13px] text-muted-foreground">Budgets are unavailable.</p>;
  }
  const currency = data?.primaryCurrency;
  if (!currency) return null;
  // Tag budgets sit inside their category's budget, so only categories get a bar.
  const budgets = data.budgets.flatMap((budget) =>
    'spentCents' in budget && !budget.tagId ? [budget] : [],
  );
  if (budgets.length === 0) return null;

  return (
    <div className="mt-6">
      <h3 className="text-[13px] font-medium text-muted-foreground">Budgets</h3>
      <ul className="mt-3 space-y-4">
        {budgets.map((budget) => {
          const over = budget.remainingCents < 0;
          const period = cadenceLabels.get(budget.cadence) ?? budget.cadence;
          return (
            <li key={budget.id}>
              <Meter
                label={budget.categoryName}
                valueLabel={`${formatCurrency(Math.abs(budget.remainingCents) / 100, currency)} ${over ? 'over' : 'left'}`}
                percent={
                  budget.availableCents > 0
                    ? (budget.spentCents / budget.availableCents) * 100
                    : budget.spentCents > 0
                      ? 100
                      : 0
                }
                description={`${formatCurrency(budget.spentCents / 100, currency)} spent ${period}`}
              />
              {budget.uncountedForeignTransactionCount > 0 ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Leaves out {budget.uncountedForeignTransactionCount} in other currencies
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
