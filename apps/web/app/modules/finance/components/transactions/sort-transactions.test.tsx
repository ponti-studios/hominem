import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const groups: unknown[] = [];
  return { file: vi.fn(), undo: vi.fn(), groups };
});

vi.mock('~/modules/finance/hooks/use-sort-queue', () => ({
  useSortQueue: () => ({
    groups: mocks.groups,
    categories: [
      { id: 'groceries', name: 'Groceries' },
      { id: 'gifts', name: 'Gifts' },
    ],
    isFetching: false,
  }),
  useSortActions: () => ({ file: mocks.file, undo: mocks.undo, isPending: false, error: null }),
}));

import { SortTransactions } from './sort-transactions';

const group = (key: string, name: string, amounts: number[]) => ({
  key,
  name,
  currencyCode: 'USD',
  suggestions: ['groceries'],
  transactions: amounts.map((amount, index) => ({
    id: `${key}-${index}`,
    amount,
    postedOn: '2026-12-05',
    accountName: 'Checking',
  })),
});

const openSort = () => {
  mocks.groups = [group('costco', 'Costco', [-200, -50]), group('lego', 'LEGO Store', [-150])];
  render(<SortTransactions />);
  fireEvent.click(screen.getByRole('button', { name: /^Categorize/ }));
};

describe('SortTransactions', () => {
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it('stays out of the way when everything has a category', () => {
    mocks.groups = [];
    const { container } = render(<SortTransactions />);
    expect(container.textContent).toBe('');
  });

  it('files only the ticked transactions', () => {
    openSort();
    fireEvent.click(screen.getByRole('checkbox', { name: /\$50\.00/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Groceries' }));
    expect(mocks.file).toHaveBeenCalledWith(
      { ids: ['costco-0'], categoryId: 'groceries' },
      expect.any(Function),
    );
  });

  it('moves a skipped merchant to the back', () => {
    openSort();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.getByText('LEGO Store')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(screen.getByText('Costco')).toBeTruthy();
  });

  it('offers to undo what it just filed', () => {
    const filed = { categoryId: 'gifts', previous: [] };
    mocks.file.mockImplementation((_input: unknown, onSaved: (value: unknown) => void) =>
      onSaved(filed),
    );
    openSort();
    fireEvent.click(screen.getByRole('button', { name: 'All categories' }));
    fireEvent.click(screen.getByRole('button', { name: 'Gifts' }));
    expect(screen.getByRole('status').textContent).toBe('2 from Costco → Gifts');

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(mocks.undo).toHaveBeenCalledWith(filed, expect.any(Function));
  });
});
