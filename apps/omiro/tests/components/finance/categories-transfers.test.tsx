// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { transferPair } from '../../fixtures/finance-ledger';
import { refuse } from '../../mocks/finance-ledger-api';
import {
  actionLabels,
  alertSpy,
  answerPrompt,
  chooseAction,
  confirmAlert,
  lastPrompt,
} from '../../mocks/native-app';
import { router } from '../../mocks/native-app-setup';
import { get, server } from '../../mocks/places-api';
import { renderScreen, sent, setUpFinanceApi, wasSent } from '../../utils/finance-screen';

const { CategoriesScreen } = await import('~/components/finance/CategoriesScreen');
const { TransfersScreen } = await import('~/components/finance/TransfersScreen');

setUpFinanceApi();

describe('categories', () => {
  const open = async (id: string) =>
    fireEvent.click(await screen.findByTestId(`category-row-${id}`));

  it('creates one, asking again with the name when it is taken', async () => {
    server.use(refuse('/categories/create', 'You already have "Dining".'));
    renderScreen(<CategoriesScreen />);
    fireEvent.click(screen.getByTestId('categories-add'));
    answerPrompt('Dining');
    expect(await sent('/categories/create')).toEqual({ name: 'Dining' });
    await waitFor(() =>
      expect(lastPrompt()).toEqual({
        message: 'You already have "Dining".',
        title: 'New category',
        value: 'Dining',
      }),
    );
  });

  it('renames, and opens the transactions of a category in use', async () => {
    renderScreen(<CategoriesScreen />);
    await open('cat-dining');
    expect(actionLabels()).toEqual(['Transactions', 'Rename', 'Merge', 'Cancel']);
    chooseAction('Transactions');
    expect(router.push).toHaveBeenCalledWith('/(protected)/finance/transactions?category=Dining');
    chooseAction('Rename');
    answerPrompt('Eating out');
    expect(await sent('/categories/rename')).toEqual({ id: 'cat-dining', name: 'Eating out' });
  });

  it('deletes an unused category after confirming', async () => {
    renderScreen(<CategoriesScreen />);
    await open('cat-empty');
    chooseAction('Delete');
    expect(wasSent('/categories/delete')).toBe(false);
    confirmAlert();
    expect(await sent('/categories/delete')).toEqual({ id: 'cat-empty' });
  });

  it('merges into another category, saying how much moves', async () => {
    renderScreen(<CategoriesScreen />);
    await open('cat-dining');
    chooseAction('Merge');
    expect(screen.queryByTestId('categories-merge-option-cat-dining')).toBeNull();
    fireEvent.click(screen.getByTestId('categories-merge-option-cat-empty'));
    expect(alertSpy.mock.lastCall?.[1]).toBe('4 transactions move. This can’t be undone.');
    confirmAlert();
    expect(await sent('/categories/merge')).toEqual({
      fromIds: ['cat-dining'],
      intoId: 'cat-empty',
    });
  });

  it('merges duplicates into the most used one and says why that failed', async () => {
    server.use(refuse('/categories/merge', 'These categories cannot be merged.'));
    renderScreen(<CategoriesScreen />);
    fireEvent.click(await screen.findByTestId('category-duplicate-cat-dining'));
    confirmAlert();
    expect(await sent('/categories/merge')).toEqual({
      fromIds: ['cat-dining-2'],
      intoId: 'cat-dining',
    });
    await waitFor(() =>
      expect(alertSpy).toHaveBeenLastCalledWith(
        'Could not merge',
        'These categories cannot be merged.',
      ),
    );
  });

  it('leaves Uncategorized alone, only showing what is in it', async () => {
    renderScreen(<CategoriesScreen />);
    await open('cat-none');
    expect(router.push).toHaveBeenCalledWith(
      '/(protected)/finance/transactions?status=uncategorized',
    );
  });

  it('shows failure with a retry, and an empty state', async () => {
    server.use(get('/api/finance/categories/list', {}, 500));
    renderScreen(<CategoriesScreen />);
    await screen.findByText('Categories unavailable');
    server.use(get('/api/finance/categories/list', { categories: [] }));
    fireEvent.click(screen.getByText('Try again'));
    await screen.findByText('No categories yet');
  });
});

describe('transfers', () => {
  const ids = ['tx-out', 'tx-in'];

  it('links a pair, and undo leaves the side that was already a transfer alone', async () => {
    server.use(get('/api/finance/ledger/transfers', { pairs: [transferPair] }));
    renderScreen(<TransfersScreen />);
    expect((await screen.findByTestId('transfer-leg-tx-out')).textContent).toContain('Checking');
    server.use(get('/api/finance/ledger/transfers', { pairs: [] }));
    fireEvent.click(screen.getByTestId('transfer-link-tx-out'));
    expect(await sent('/transactions/transfer/pair')).toEqual({ ids });
    await screen.findByText('Nothing to check');
    fireEvent.click(await screen.findByTestId('transfers-undo'));
    expect(await sent('/transactions/transfer/unlink')).toEqual({
      id: 'tx-out',
      keepAsTransfer: ['tx-out'],
    });
  });

  it('dismisses a pair and can ask about it again', async () => {
    server.use(get('/api/finance/ledger/transfers', { pairs: [transferPair] }));
    renderScreen(<TransfersScreen />);
    fireEvent.click(await screen.findByTestId('transfer-dismiss-tx-out'));
    expect(await sent('/transactions/transfer/dismiss')).toEqual({ ids });
    fireEvent.click(await screen.findByTestId('transfers-undo'));
    expect(await sent('/transactions/transfer/restore')).toEqual({ ids });
  });

  it('keeps the pair when the answer could not be saved', async () => {
    server.use(
      get('/api/finance/ledger/transfers', { pairs: [transferPair] }),
      refuse('/transactions/transfer/pair', 'Unlink existing transfer pairs first.'),
    );
    renderScreen(<TransfersScreen />);
    fireEvent.click(await screen.findByTestId('transfer-link-tx-out'));
    await waitFor(() =>
      expect(alertSpy).toHaveBeenCalledWith(
        'Could not save',
        'Unlink existing transfer pairs first.',
      ),
    );
    expect(screen.getByTestId('transfer-pair-tx-out')).toBeTruthy();
    expect(screen.queryByTestId('transfers-undo')).toBeNull();
  });

  it('offers a retry when the pairs cannot be loaded', async () => {
    server.use(get('/api/finance/ledger/transfers', { pairs: 'broken' }));
    renderScreen(<TransfersScreen />);
    await screen.findByText('Transfers unavailable');
    server.use(get('/api/finance/ledger/transfers', { pairs: [] }));
    fireEvent.click(screen.getByText('Try again'));
    await screen.findByText('Nothing to check');
  });
});
