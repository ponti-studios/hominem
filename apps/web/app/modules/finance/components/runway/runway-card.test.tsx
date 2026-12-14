import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import { RunwayCard } from './runway-card';

type Props = ComponentProps<typeof RunwayCard>;

const settings: Props['settings'] = {
  currencyCode: 'USD',
  currencies: ['USD'],
  budgets: [],
  categories: [],
};

const funded: Props['live'] = {
  currencyCode: 'USD',
  startingCash: 18000,
  weeklyRecurringOutflow: 345,
  weeklyVariableAllowance: 0,
  asOfDate: '2026-12-09',
  warnings: [],
};

function renderCard(live: Partial<Props['live']>) {
  const router = createMemoryRouter([
    { path: '/', element: <RunwayCard live={{ ...funded, ...live }} settings={settings} /> },
  ]);
  return render(<RouterProvider router={router} />);
}

afterEach(cleanup);

describe('RunwayCard', () => {
  it('leads with the months the cash lasts', () => {
    renderCard({});
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('months')).toBeInTheDocument();
    expect(screen.getByText('$18,000.00')).toBeInTheDocument();
  });

  it('says unknown, not zero or unlimited, until a currency is configured', () => {
    renderCard({
      currencyCode: null,
      startingCash: 0,
      weeklyRecurringOutflow: 0,
      warnings: ['Choose a Finance currency to load your cash and transaction history.'],
    });
    expect(screen.getByText('—', { selector: 'span.text-6xl' })).toBeInTheDocument();
    expect(screen.queryByText('∞')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Needs attention')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  });
});
