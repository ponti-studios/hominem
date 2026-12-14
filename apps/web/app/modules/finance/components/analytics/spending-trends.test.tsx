import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { SpendingTrends } from './spending-trends';

afterEach(cleanup);

const data = {
  currencyCodes: ['GBP'],
  data: [{ date: '2026-11', income: 3000, expenses: 1200, amount: 1800, count: 4, average: 1050 }],
  stats: {
    total: 4200,
    average: 4200,
    min: 4200,
    max: 4200,
    trend: 'stable' as const,
    changePercentage: 0,
    totalIncome: 3000,
    totalExpenses: 1200,
    averageIncome: 3000,
    averageExpenses: 1200,
    count: 1,
    periodCovered: 'month',
  },
};

describe('SpendingTrends', () => {
  it('prints the headline figures in the series currency', () => {
    render(
      <SpendingTrends data={data} currency="GBP" groupBy="month" loading={false} error={null} />,
    );

    expect(screen.getByText('£3,000.00')).toBeInTheDocument();
    expect(screen.getByText('£1,800.00')).toBeInTheDocument();
    expect(screen.getByText('Spent per month')).toBeInTheDocument();
    expect(screen.queryByText(/\$/)).not.toBeInTheDocument();
  });

  it('says so when the range is empty', () => {
    render(
      <SpendingTrends
        data={{ currencyCodes: [], data: [] }}
        currency={undefined}
        groupBy="month"
        loading={false}
        error={null}
      />,
    );

    expect(screen.getByText('Nothing in this range')).toBeInTheDocument();
  });
});
