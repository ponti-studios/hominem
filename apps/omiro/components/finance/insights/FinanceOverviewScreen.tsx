import type { AccountListOutput, TransactionListOutput } from '@hominem/rpc/finance';
import {
  groupAccounts,
  monthlyBurn,
  monthsLabel,
  runwayMonths,
  totalsByCurrency,
} from '@hominem/utils/finance';
import { useRouter } from 'expo-router';

import { AppText } from '~/components/ui/app-text';
import { EmptyState } from '~/components/ui/EmptyState';
import { AppScreen, GroupRow, RowGroup, ScreenStatus } from '~/components/ui/screen-kit';
import {
  useBudgets,
  useFinanceAccountList,
  useFinanceRefresh,
  useRecentTransactions,
  useRunwayForecast,
} from '~/services/finance/use-finance-insights';
import {
  FINANCE_ACCOUNTS_ROUTE,
  FINANCE_ANALYTICS_ROUTE,
  FINANCE_BUDGETS_ROUTE,
  FINANCE_NEW_ACCOUNT_ROUTE,
  FINANCE_PLANNER_ROUTE,
  FINANCE_RUNWAY_ROUTE,
  FINANCE_TRANSACTIONS_ROUTE,
  getFinanceTransactionRoute,
} from '~/services/navigation/routes';

import { formatFinanceMoney } from '../finance-format';
import { budgetMeters, remainingLabel, shortDay } from './insights-format';
import { Figure, MeterRow, Money, RetryRow } from './parts';
import { SpendingPace } from './SpendingPace';

const METERS_SHOWN = 3;

type Accounts = AccountListOutput['accounts'];

const formatTotals = (totals: ReturnType<typeof totalsByCurrency>) =>
  totals.map(({ cents, currencyCode }) => formatFinanceMoney(cents / 100, currencyCode));

/** Currencies don't add up, so the one most accounts use leads and the rest follow. */
function NetWorth({ accounts }: { accounts: Accounts }) {
  const counted = accounts.filter((account) => account.includeInNetWorth);
  const totals = totalsByCurrency(counted);
  const [lead, ...others] = formatTotals(totals);
  return (
    <Figure
      label="Net worth"
      sub={others.join(' · ')}
      testID="finance-net-worth"
      tone={(totals[0]?.cents ?? 0) < 0 ? 'destructiveText' : 'foreground'}
      value={lead ?? '—'}
    />
  );
}

function AccountGroups({ accounts }: { accounts: Accounts }) {
  const router = useRouter();
  return (
    <RowGroup title="Accounts">
      {groupAccounts(accounts).map(({ label, totals }) => {
        const total = formatTotals(totals).join(' · ');
        return (
          <GroupRow
            accessibilityLabel={`${label}, ${total}`}
            key={label}
            onPress={() => router.push(FINANCE_ACCOUNTS_ROUTE)}
            testID={`finance-accounts-${label.toLowerCase().replaceAll(' ', '-')}`}
            title={label}
            trailing={<AppText variant="numeric">{total}</AppText>}
            trailingIcon="chevron"
          />
        );
      })}
    </RowGroup>
  );
}

function Links() {
  const router = useRouter();
  const { data } = useRunwayForecast();
  const runway = data?.runway;
  const months = runway?.currencyCode
    ? monthsLabel(
        runwayMonths(
          runway.startingCash,
          monthlyBurn(runway.weeklyRecurringOutflow + runway.weeklyVariableAllowance),
        ),
      )
    : null;
  return (
    <RowGroup>
      <GroupRow
        leading="list.bullet"
        onPress={() => router.push(FINANCE_TRANSACTIONS_ROUTE)}
        testID="finance-open-transactions"
        title="Transactions"
        trailingIcon="chevron"
      />
      <GroupRow
        leading="chart.bar"
        onPress={() => router.push(FINANCE_ANALYTICS_ROUTE)}
        testID="finance-open-analytics"
        title="Analytics"
        trailingIcon="chevron"
      />
      <GroupRow
        accessibilityLabel={months ? `Runway, ${months} months` : 'Runway'}
        leading="clock"
        onPress={() => router.push(FINANCE_RUNWAY_ROUTE)}
        testID="finance-open-runway"
        title="Runway"
        trailing={
          months ? (
            <AppText numeric tone="mutedForeground" variant="subhead">
              {`${months} mo`}
            </AppText>
          ) : null
        }
        trailingIcon="chevron"
      />
      <GroupRow
        leading="calendar"
        onPress={() => router.push(FINANCE_PLANNER_ROUTE)}
        testID="finance-open-planner"
        title="Planner"
        trailingIcon="chevron"
      />
      <GroupRow
        leading="checklist"
        onPress={() => router.push(FINANCE_BUDGETS_ROUTE)}
        testID="finance-open-budgets"
        title="Budgets"
        trailingIcon="chevron"
      />
    </RowGroup>
  );
}

/** The budgets closest to their limit. The rest are on the Budgets screen. */
function TightestBudgets() {
  const router = useRouter();
  const { data, isError, refetch } = useBudgets();
  if (!data) {
    return isError ? (
      <RowGroup title="Budgets">
        <RetryRow onRetry={refetch} testID="finance-budgets-retry" title="Budgets unavailable" />
      </RowGroup>
    ) : null;
  }
  const currency = data.primaryCurrency ?? '';
  return (
    <RowGroup title="Budgets">
      {budgetMeters(data)
        .slice(0, METERS_SHOWN)
        .map((meter) => (
          <MeterRow
            detail={`${formatFinanceMoney(meter.spent, currency)} this ${meter.cadence}`}
            fraction={meter.fraction}
            key={meter.id}
            onPress={() => router.push(FINANCE_BUDGETS_ROUTE)}
            over={meter.remaining < 0}
            testID={`finance-budget-${meter.id}`}
            title={meter.name}
            value={remainingLabel(meter.remaining, currency)}
          />
        ))}
    </RowGroup>
  );
}

function TransactionRow({ transaction }: { transaction: TransactionListOutput['data'][number] }) {
  const router = useRouter();
  const { amount, currencyCode, excluded, id } = transaction;
  const title =
    transaction.merchantName?.trim() || transaction.description?.trim() || 'Transaction';
  const day = shortDay(transaction.postedOn);
  return (
    <GroupRow
      accessibilityLabel={[
        title,
        day,
        formatFinanceMoney(amount, currencyCode),
        excluded ? 'excluded' : null,
      ]
        .filter(Boolean)
        .join(', ')}
      muted={excluded}
      onPress={() => router.push(getFinanceTransactionRoute(id))}
      subtitle={[day, transaction.categoryName].filter(Boolean).join(' · ')}
      testID={`finance-recent-${id}`}
      title={title}
      trailing=<Money amount={amount} currency={currencyCode} muted={excluded} signed />
    />
  );
}

function Recent() {
  const { data, isError, refetch } = useRecentTransactions();
  return (
    <RowGroup title="Recent">
      {isError && !data ? (
        <RetryRow
          onRetry={refetch}
          testID="finance-recent-retry"
          title="Transactions unavailable"
        />
      ) : null}
      {data?.data.map((transaction) => (
        <TransactionRow key={transaction.id} transaction={transaction} />
      ))}
    </RowGroup>
  );
}

/** What am I worth, and how is the month going? */
export function FinanceOverviewScreen() {
  const router = useRouter();
  const { data, isError, refetch } = useFinanceAccountList();
  const refresh = useFinanceRefresh();

  if (!data) {
    return (
      <AppScreen>
        <ScreenStatus
          error={isError}
          onRetry={() => {
            void refetch();
          }}
          title="Finance unavailable"
        />
      </AppScreen>
    );
  }
  if (data.accounts.length === 0) {
    return (
      <AppScreen {...refresh} testID="finance-screen">
        <EmptyState
          action={{
            label: 'Add account',
            onPress: () => router.push(FINANCE_NEW_ACCOUNT_ROUTE),
          }}
          icon="dollarsign.circle"
          title="No accounts yet"
        />
      </AppScreen>
    );
  }
  return (
    <AppScreen {...refresh} testID="finance-screen">
      <NetWorth accounts={data.accounts} />
      <SpendingPace />
      <Links />
      <AccountGroups accounts={data.accounts} />
      <TightestBudgets />
      <Recent />
    </AppScreen>
  );
}
