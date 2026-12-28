import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(),
  invalidate: vi.fn(),
  list: vi.fn(),
  accountsMap: new Map([['account-1', { id: 'account-1', name: 'Everyday' }]]),
}));

vi.mock('@hominem/rpc/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@hominem/rpc/react')>()),
  useApiClient: () => ({}),
}));
vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }: { queryKey: unknown[] }) => {
    const key = queryKey.map(String).join('.');
    if (key.includes('options'))
      return {
        data: {
          categories: [{ id: 'category-1', name: 'Food' }],
          tags: [{ id: 'tag-1', name: 'Coffee' }],
        },
        isLoading: false,
      };
    if (key.includes('current'))
      return { data: { rulebook: { merchantRules: [] } }, isLoading: false };
    return { data: undefined, isLoading: false };
  },
  useMutation: () => ({ mutate: mocks.mutate, reset: vi.fn(), isPending: false, error: null }),
  useQueryClient: () => ({ invalidateQueries: mocks.invalidate }),
}));
vi.mock('~/modules/finance/hooks/use-transfer-pairs', () => ({
  useTransferPairs: () => ({ pairs: [] }),
  useAnswerTransferPair: () => ({ answer: vi.fn(), isPending: false, error: null }),
}));
vi.mock('~/modules/finance/hooks/use-finance-data', () => ({
  useFinanceAccounts: () => ({ accountsMap: mocks.accountsMap, refetch: vi.fn() }),
  useFinanceTransactions: (input: unknown) => {
    mocks.list(input);
    return {
      transactions: [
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
      totalTransactions: 1,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    };
  },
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
  it('shows a transaction and applies a category to the selection in one tap', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(screen.getByText('Coffee Shop')).toBeInTheDocument();
    expect(screen.getByLabelText('Search transactions')).toBeInTheDocument();
    expect(screen.getAllByTitle('Uncategorized')[0]).toBeInTheDocument();
    expect(screen.getByText('-£8.50')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Select Coffee Shop' }));
    expect(screen.getByText('1 selected')).toBeInTheDocument();

    // The bar offers categories as one-tap chips: tick, tap, done. No Apply step.
    await user.click(screen.getByRole('button', { name: 'Food' }));
    expect(mocks.mutate).toHaveBeenCalledWith({
      ids: ['transaction-1'],
      action: { action: 'category', categoryId: 'category-1' },
    });
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument();
  });

  it('opens the full category sheet from the bar when a chip is not enough', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('checkbox', { name: 'Select Coffee Shop' }));

    await user.click(screen.getByRole('button', { name: 'All categories' }));
    await user.click(await screen.findByRole('option', { name: 'Food' }));
    expect(mocks.mutate).toHaveBeenCalledWith({
      ids: ['transaction-1'],
      action: { action: 'category', categoryId: 'category-1' },
    });
  });

  it('changes one row from its own category without selecting anything', async () => {
    const user = userEvent.setup();
    renderPage();

    // Each row shows its category twice (a column on desktop, a subtitle on phone);
    // CSS hides one, jsdom shows both.
    await user.click(
      screen.getAllByRole('button', { name: 'Change category for Coffee Shop' })[0]!,
    );
    expect(screen.queryByText('1 selected')).not.toBeInTheDocument();
    await user.click(await screen.findByRole('option', { name: 'Food' }));
    expect(mocks.mutate).toHaveBeenCalledWith({
      ids: ['transaction-1'],
      action: { action: 'category', categoryId: 'category-1' },
    });
  });

  it('offers Select all from the bar menu, not the bar itself', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('checkbox', { name: 'Select Coffee Shop' }));
    expect(screen.queryByRole('button', { name: /select all/i })).not.toBeInTheDocument();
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

  it('asks for what the URL filters describe', () => {
    renderPage(
      '/finance/transactions?search=coffee&account=account-1&category=Food&status=uncategorized&min=5&sort=biggest',
    );

    expect(mocks.list).toHaveBeenLastCalledWith(
      expect.objectContaining({
        query: {
          search: 'coffee',
          accountIds: ['account-1'],
          categoryName: 'Food',
          uncategorizedOnly: 'true',
          min: '5',
          sort: 'biggest',
        },
      }),
    );
  });

  it('filters and sorts from the list itself', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText('Search transactions'), 'coffee');
    await waitFor(() =>
      expect(mocks.list).toHaveBeenLastCalledWith(
        expect.objectContaining({ query: { search: 'coffee' } }),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Filters' }));
    await user.click(screen.getByRole('button', { name: /^Sort/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Biggest first' }));
    await user.click(screen.getByRole('button', { name: /^Category/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Food' }));
    expect(mocks.list).toHaveBeenLastCalledWith(
      expect.objectContaining({
        query: { search: 'coffee', sort: 'biggest', categoryName: 'Food' },
      }),
    );
  });

  it('shows what is switched on as chips that take it off again', async () => {
    const user = userEvent.setup();
    renderPage('/finance/transactions?account=account-1&category=Food&sort=biggest');

    expect(screen.getByRole('button', { name: 'Filters, 2 applied' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove Food' }));
    expect(mocks.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ query: { accountIds: ['account-1'], sort: 'biggest' } }),
    );

    await user.click(screen.getByRole('button', { name: 'Remove Biggest first' }));
    await user.click(screen.getByRole('button', { name: 'Remove Everyday' }));
    expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ query: {} }));
    expect(screen.queryByRole('group', { name: 'Active filters' })).not.toBeInTheDocument();
  });

  it('opens a transaction selected from the global command search', async () => {
    const user = userEvent.setup();
    renderPage('/finance/transactions?search=coffee&transactionId=transaction-1');

    const dialog = await screen.findByRole('dialog', { name: 'Transaction details' });
    expect(dialog).toHaveClass('rounded-2xl', 'bg-popover/75', 'backdrop-blur-2xl', 'shadow-2xl');
    expect(document.querySelector('[data-slot="dialog-overlay"]')).toHaveClass('backdrop-blur-md');
    expect(screen.getByRole('textbox', { name: 'Merchant' })).toHaveValue('Coffee Shop');
    // Cents show, and the raw number appears only while editing.
    const amount = screen.getByRole('textbox', { name: 'Amount' });
    expect(amount).toHaveValue('-£8.50');
    await user.click(amount);
    expect(amount).toHaveValue('-8.5');
    // Emptying it puts the old amount back instead of saving zero.
    await user.clear(amount);
    await user.tab();
    expect(amount).toHaveValue('-£8.50');
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(await screen.findByRole('list', { name: 'Transactions' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Transaction details' })).not.toBeInTheDocument();
  });
});
