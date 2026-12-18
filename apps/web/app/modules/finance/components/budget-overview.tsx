import { Spinner } from '@ponti-studios/ui/feedback';
import { Card, CardContent, CardHeader, CardTitle } from '@ponti-studios/ui/primitives';
import { Target } from 'lucide-react';

import { useMonthlyStats } from '~/modules/finance/hooks/use-monthly-stats';
import { useRunwaySettings } from '~/modules/finance/hooks/use-runway-settings';
import { formatCurrency } from '~/modules/finance/lib/number.utils';

interface BudgetOverviewProps {
  selectedMonthYear?: string;
}

type BudgetSettings = NonNullable<ReturnType<typeof useRunwaySettings>['data']>;
type BudgetStats = ReturnType<typeof useMonthlyStats>['stats'];
type SettingsError = ReturnType<typeof useRunwaySettings>['error'];
type StatsError = ReturnType<typeof useMonthlyStats>['error'];

type BudgetSummary = {
  currencyCode: string;
  totalBudgeted: number;
  totalActual: number | null;
  variance: number | null;
};

function totalBudgetedFor(settings: BudgetSettings) {
  return (
    settings.budgets
      .filter((budget) => budget.currencyCode === settings.currencyCode)
      .reduce((sum, budget) => sum + budget.amount, 0) ?? 0
  );
}

function totalActualFor(stats: BudgetStats, currencyCode: string | undefined) {
  if (!stats || !currencyCode) return null;
  const currencyTotal = stats.currencyBreakdown.find(
    (entry) => entry.currencyCode === currencyCode,
  );
  return currencyTotal?.expenses ?? (stats.currencyCode === currencyCode ? stats.expenses : null);
}

function summarizeBudget(
  settings: BudgetSettings | undefined,
  stats: BudgetStats,
): BudgetSummary | null {
  if (!settings?.currencyCode || settings.budgets.length === 0) return null;
  const totalBudgeted = totalBudgetedFor(settings);
  if (totalBudgeted === 0) return null;
  const totalActual = totalActualFor(stats, settings.currencyCode);
  const variance = totalActual === null ? null : totalBudgeted - totalActual;
  return {
    currencyCode: settings.currencyCode,
    totalBudgeted,
    totalActual,
    variance,
  };
}

function BudgetLoadingCard() {
  return (
    <Card>
      <CardContent>
        <div className="text-center">
          <div className="mx-auto">
            <Spinner size="sm" />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Loading budget data...</p>
        </div>
      </CardContent>
    </Card>
  );
}

function BudgetErrorCard({
  errorCategories,
  errorStats,
}: {
  errorCategories: SettingsError;
  errorStats: StatsError;
}) {
  return (
    <Card>
      <CardContent className="text-center py-6">
        <h3 className="text-sm font-semibold text-foreground mb-1">Error Loading Budget Data</h3>
        <p className="text-xs text-muted-foreground">
          {errorCategories?.message || errorStats || 'An error occurred while loading data'}
        </p>
      </CardContent>
    </Card>
  );
}

function BudgetPerformanceCard({ summary }: { summary: BudgetSummary }) {
  const { currencyCode, totalBudgeted, totalActual, variance } = summary;
  const isOverBudget = variance !== null && variance < 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <Target className="size-4" />
          Budget Performance · {currencyCode}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <div className="text-xs text-muted-foreground">Budgeted</div>
            <div className="text-lg font-semibold text-foreground">
              {formatCurrency(totalBudgeted, currencyCode)}
            </div>
          </div>
          <div className="flex items-center justify-between">
            <div className="text-xs text-muted-foreground">Actual</div>
            <div className="text-lg font-semibold">
              {totalActual === null
                ? 'No matching-currency activity'
                : formatCurrency(totalActual, currencyCode)}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <div className="text-xs text-muted-foreground">
              {variance === null ? 'Status' : isOverBudget ? 'Over Budget' : 'Remaining'}
            </div>
            <div className="text-lg font-semibold">
              {variance === null ? '—' : formatCurrency(Math.abs(variance), currencyCode)}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function BudgetOverview({ selectedMonthYear }: BudgetOverviewProps) {
  const {
    data: settings,
    isLoading: isLoadingCategories,
    error: errorCategories,
  } = useRunwaySettings();

  const {
    stats: statsResult,
    isLoading: isLoadingStats,
    error: errorStats,
  } = useMonthlyStats(selectedMonthYear || '');

  if (isLoadingCategories || isLoadingStats) {
    return <BudgetLoadingCard />;
  }

  if (errorCategories || errorStats) {
    return <BudgetErrorCard errorCategories={errorCategories} errorStats={errorStats} />;
  }

  const summary = summarizeBudget(settings, statsResult);

  if (!summary) {
    return null;
  }

  return <BudgetPerformanceCard summary={summary} />;
}
