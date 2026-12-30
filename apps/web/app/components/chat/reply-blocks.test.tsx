import groceries from '@hominem/chat/fixtures/blocks/groceries.json';
import longLabels from '@hominem/chat/fixtures/blocks/long-labels.json';
import monthlyStats from '@hominem/chat/fixtures/blocks/monthly-stats.json';
import spendingChart from '@hominem/chat/fixtures/blocks/spending-chart.json';
import travelTimeline from '@hominem/chat/fixtures/blocks/travel-timeline.json';
import unknownType from '@hominem/chat/fixtures/blocks/unknown-type.json';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { ReplyBlocks } from './reply-blocks';

describe('ReplyBlocks', () => {
  it('renders server finance blocks through the generative-ui vocabulary', () => {
    render(
      <ReplyBlocks
        blocks={[groceries, spendingChart, monthlyStats, travelTimeline, unknownType, {}]}
      />,
    );

    const list = screen.getByRole('region', { name: 'Groceries' });
    expect(screen.getByRole('heading', { name: 'Groceries' })).toBeDefined();
    expect(within(list).getByText('$412.08')).toBeDefined();
    expect(within(list).getAllByText("Trader Joe's").length).toBeGreaterThan(0);
    expect(screen.queryByText('Berkeley Bowl')).toBeNull();

    fireEvent.click(within(list).getByRole('button', { name: 'Show all 7' }));
    expect(within(list).getByText('Berkeley Bowl')).toBeDefined();
    fireEvent.click(within(list).getByRole('button', { name: 'Show less' }));
    expect(screen.queryByText('Berkeley Bowl')).toBeNull();

    expect(screen.getByRole('heading', { name: 'Spending by category' })).toBeDefined();
    expect(screen.getByText('Rent')).toBeDefined();
    expect(screen.getByText('$1,450.00')).toBeDefined();

    expect(screen.getByRole('heading', { name: 'July 2026' })).toBeDefined();
    expect(screen.getByText('$2,000.00')).toBeDefined();
    expect(screen.getByText('$1,105.00')).toBeDefined();

    expect(screen.getByRole('heading', { name: 'Travel timeline' })).toBeDefined();
    expect(screen.getByText('Lisbon')).toBeDefined();
    expect(screen.getByText('2 more not shown')).toBeDefined();

    expect(screen.getByText(unknownType.fallback)).toBeDefined();
  });

  it('keeps long ledger labels and empty lists readable', () => {
    render(
      <ReplyBlocks
        blocks={[
          longLabels,
          {
            type: 'list',
            version: 1,
            id: 'empty',
            fallback: 'Empty',
            data: { title: 'Empty', rows: [] },
          },
        ]}
      />,
    );

    expect(
      screen.getByText(
        'An unreasonably long merchant name that should wrap and never push the amount off screen',
      ),
    ).toBeDefined();
    expect(screen.getByText('$1,234,567.89')).toBeDefined();
    expect(screen.getByText('Nothing to show yet.')).toBeDefined();
  });

  it('renders list rows with an internal href as clickable links', () => {
    render(
      <MemoryRouter>
        <ReplyBlocks
          blocks={[
            {
              type: 'list',
              version: 1,
              id: 'accounts',
              fallback: 'Finance accounts: Starling Bank.',
              data: {
                title: 'Accounts',
                rows: [
                  {
                    id: 'acct-1',
                    title: 'Starling Bank',
                    subtitle: 'checking',
                    href: '/finance/accounts/acct-1',
                    value: { kind: 'money', amount: 1250.5, currency: 'GBP' },
                  },
                ],
              },
            },
          ]}
        />
      </MemoryRouter>,
    );

    const link = screen.getByRole('link', { name: /Starling Bank/ });
    expect(link.getAttribute('href')).toBe('/finance/accounts/acct-1');
  });

  it('groups list rows under their group heading', () => {
    render(
      <ReplyBlocks
        blocks={[
          {
            type: 'list',
            version: 1,
            id: 'grouped',
            fallback: 'Two Weeks in Europe: Borough Market.',
            data: {
              title: 'Places lists',
              subtitle: 'A subtitle that should not render',
              rows: [
                {
                  id: 'list-1:place-1',
                  group: 'Two Weeks in Europe',
                  title: 'Borough Market',
                  subtitle: '8 Southwark St, London SE1 1TL, UK',
                },
              ],
            },
          },
        ]}
      />,
    );

    expect(screen.getByText('Two Weeks in Europe')).toBeDefined();
    expect(screen.getByText('Borough Market')).toBeDefined();
    expect(screen.queryByText('A subtitle that should not render')).toBeNull();
  });
});
