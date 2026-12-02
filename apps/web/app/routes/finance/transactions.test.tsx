import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  invalidate: vi.fn(),
  accountsMap: new Map([['account-1', { id: 'account-1', name: 'Everyday' }]]),
}));

vi.mock('@hominem/rpc/react', () => ({ useApiClient: () => ({}) }));
vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }: { queryKey: unknown[] }) => {
    const key = queryKey.map(String).join('.');
    if (key.includes('queue')) return { data: { verdicts: [] }, isLoading: false };
    if (key.includes('options'))
      return {
        data: {
          categories: [{ id: 'category-1', name: 'Food' }],
          suggestedCategories: ['Groceries'],
          tags: [{ id: 'tag-1', name: 'Coffee' }],
        },
        isLoading: false,
      };
    if (key.includes('current'))
      return { data: { rulebook: { merchantRules: [] } }, isLoading: false };
    return {
      data: {
        data: [
          {
            id: 'transaction-1',
            userId: 'user-1',
            accountId: 'account-1',
            accountName: 'Everyday',
            amount: -8.5,
            description: 'Coffee shop',
            postedOn: '2026-11-14',
            merchantName: 'Coffee Shop',
            currencyCode: 'GBP',
            transactionType: 'expense',
            categoryId: null,
            categoryName: null,
            tags: [],
            notes: null,
            counterpartId: null,
            recurring: false,
            pending: false,
            excluded: false,
            source: null,
          },
        ],
        filteredCount: 1,
        nextCursor: null,
      },
      isLoading: false,
      isFetching: false,
      error: null,
    };
  },
  useMutation: () => ({ mutate: mocks.mutate, isPending: false, error: null }),
  useQueryClient: () => ({ invalidateQueries: mocks.invalidate }),
}));
vi.mock('~/modules/finance/hooks/use-finance-data', () => ({
  useFinanceAccounts: () => ({ accountsMap: mocks.accountsMap }),
}));

import FinanceTransactionsPage from './transactions';

function renderPage(entry = '/finance/transactions') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <FinanceTransactionsPage />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  mocks.mutate.mockReset();
});

describe('Finance Transactions ledger', () => {
  it('shows a single-line transaction and applies a category to selected rows', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(screen.getByText('Coffee Shop')).toBeInTheDocument();
    expect(screen.queryByLabelText('Search transactions')).not.toBeInTheDocument();
    expect(screen.getByTitle('Uncategorized')).toBeInTheDocument();
    expect(screen.getByLabelText('-£8.50')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Select Coffee Shop' }));
    expect(screen.getByText('1 selected')).toBeInTheDocument();

    const categorySelect = screen.getAllByRole('combobox', { name: 'Category' }).at(-1)!;
    await user.click(categorySelect);
    await user.click(await screen.findByRole('option', { name: 'Food' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(mocks.mutate).toHaveBeenCalledWith({
      ids: ['transaction-1'],
      action: { action: 'category', categoryId: 'category-1' },
    });
  });

  it('offers starter categories the user lacks, and applies one by name', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('checkbox', { name: 'Select Coffee Shop' }));

    const categorySelect = screen.getAllByRole('combobox', { name: 'Category' }).at(-1)!;
    await user.click(categorySelect);
    // The suggestion sits next to the user's own categories, marked as new.
    expect(await screen.findByRole('option', { name: 'Food' })).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'Groceries (new)' }));
    await user.click(screen.getByRole('button', { name: 'Apply' }));

    // The page turns this into a real category inside the apply step; nothing exists before that.
    expect(mocks.mutate).toHaveBeenLastCalledWith({
      ids: ['transaction-1'],
      action: { action: 'category', categoryId: 'suggested:Groceries' },
    });
  });

  it('keeps secondary bulk actions in a compact menu', async () => {
    const user = userEvent.setup();
    renderPage();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Coffee Shop' }));
    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Edit tags…' }));

    expect(screen.getByRole('heading', { name: 'Edit tags' })).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Tag' }));
    await user.click(await screen.findByRole('option', { name: 'Coffee' }));
    await user.click(screen.getByRole('button', { name: 'Apply to 1' }));
    expect(mocks.mutate).toHaveBeenCalledWith({
      ids: ['transaction-1'],
      action: { action: 'tags', tagIds: ['tag-1'] },
    });
  });

  it('opens a transaction selected from the global command search', async () => {
    const user = userEvent.setup();
    renderPage('/finance/transactions?search=coffee&transactionId=transaction-1');

    const dialog = await screen.findByRole('dialog', { name: 'Transaction details' });
    expect(dialog).toHaveClass('rounded-2xl', 'bg-popover/75', 'backdrop-blur-2xl', 'shadow-2xl');
    expect(document.querySelector('[data-slot="dialog-overlay"]')).toHaveClass('backdrop-blur-md');
    expect(screen.getByLabelText('Merchant')).toHaveValue('Coffee Shop');
    expect(screen.getByLabelText('Amount')).toHaveValue(-8.5);
    expect(screen.getByText('£')).toBeInTheDocument();
    expect(screen.queryByText('2026-11-14 · GBP')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('list', { name: 'Transactions' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Transaction details' })).not.toBeInTheDocument();
  });
});
