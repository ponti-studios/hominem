import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mutate = vi.fn();

vi.mock('~/modules/finance/hooks/use-categories', () => ({
  useCategories: () => ({
    data: [
      { id: 'busy', name: 'Income', transactionCount: 8 },
      { id: 'empty', name: 'Income', transactionCount: 0 },
      { id: 'dining', name: 'Dining', transactionCount: 2 },
    ],
    isLoading: false,
  }),
  useChangeCategory: () => ({ mutate, reset: vi.fn(), isPending: false }),
}));

import CategoriesPage from './categories';

afterEach(cleanup);

describe('CategoriesPage', () => {
  it('asks in the app before combining duplicates', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CategoriesPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: 'Merge' }));
    const dialog = screen.getByRole('dialog', { name: 'Combine the 2 "Income" categories?' });
    expect(mutate).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Merge' }));
    expect(mutate).toHaveBeenCalledWith(
      { type: 'merge', fromIds: ['empty'], intoId: 'busy' },
      expect.anything(),
    );
  });

  it('asks before merging one category into another, then says it did', async () => {
    mutate.mockImplementation((_change, { onSuccess }) => onSuccess());
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CategoriesPage />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /^Dining/ }));
    await user.click(screen.getByRole('button', { name: 'Merge into…' }));
    await user.click(screen.getAllByRole('option', { name: 'Income' })[0]!);
    // One dialog the whole way through.
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    const dialog = screen.getByRole('dialog', { name: 'Merge "Dining" into "Income"?' });

    await user.click(within(dialog).getByRole('button', { name: 'Merge' }));
    expect(mutate).toHaveBeenLastCalledWith(
      { type: 'merge', fromIds: ['dining'], intoId: 'busy' },
      expect.anything(),
    );
    expect(screen.getByRole('status')).toHaveTextContent('Merged Dining into Income.');
  });
});
