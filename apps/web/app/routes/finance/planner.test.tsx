import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';

type Fixture = {
  asOfDate: string;
  currencyCode: string;
  availableCurrencies: string[];
  startingCash: number | null;
  monthlyIncome: number;
  monthlyExpenses: number;
};

const context = vi.hoisted(
  (): {
    data: Fixture;
    isLoading: boolean;
    isError: boolean;
    error: null;
    refetch: () => void;
  } => ({
    data: {
      asOfDate: '2026-12-09',
      currencyCode: 'USD',
      availableCurrencies: ['USD'],
      startingCash: 22061,
      monthlyIncome: 6700,
      monthlyExpenses: 1000,
    },
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
);

vi.mock('~/modules/finance/hooks/use-affordability', () => ({
  useAffordabilityContext: () => context,
  useSaveAffordabilityCurrency: () => ({ mutate: vi.fn() }),
}));

import PlannerPage from './planner';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('PlannerPage', () => {
  it('answers with the lowest point, and your usual income and spending as repeating rows', () => {
    render(<PlannerPage />);
    expect(screen.getByRole('heading', { name: 'Planner' })).toBeInTheDocument();
    expect(screen.getAllByText('$21,137.92').length).toBeGreaterThan(0);
    expect(screen.getByText('low on Dec 30')).toBeInTheDocument();
    expect(screen.getByText('Income')).toBeInTheDocument();
    expect(screen.getByText('Monthly')).toBeInTheDocument();
    expect(screen.getByText('Spending')).toBeInTheDocument();
    expect(screen.getByText('Weekly')).toBeInTheDocument();
  });

  it('brings back the plan saved on this device', async () => {
    window.localStorage.setItem(
      'hominem:finance:planner:v1',
      JSON.stringify({
        items: [{ id: 'a', name: 'Rent', amount: -1850, date: '2027-01-01', repeat: 'monthly' }],
        cash: '1150',
      }),
    );
    render(<PlannerPage />);
    expect(await screen.findByText('Rent')).toBeInTheDocument();
    expect(screen.queryByText('Spending')).not.toBeInTheDocument();
    expect(screen.getByText('low on Mar 1')).toBeInTheDocument();
  });

  it('offers adding a transaction once the numbers are known', () => {
    render(<PlannerPage />);
    expect(screen.getByRole('button', { name: /add/i })).toBeEnabled();
  });

  it('asks for numbers when the history has none', () => {
    context.data = { ...context.data, startingCash: null };
    render(<PlannerPage />);
    expect(screen.getByText('Set your numbers')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add/i })).toBeDisabled();
  });
});
