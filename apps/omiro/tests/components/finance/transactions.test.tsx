// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  coffee,
  payroll,
  transferIn,
  transferOut,
  transferPair,
} from '../../fixtures/finance-ledger';
import {
  listQueries,
  refuse,
  transactionList,
  transactionPage,
} from '../../mocks/finance-ledger-api';
import {
  actionLabels,
  alertSpy,
  answerPrompt,
  chooseAction,
  confirmAlert,
  lastPrompt,
} from '../../mocks/native-app';
import { route, router } from '../../mocks/native-app-setup';
import { get, server } from '../../mocks/places-api';
import { renderScreen, sent, setUpFinanceApi, wasSent } from '../../utils/finance-screen';

const { TransactionsScreen } = await import('~/components/finance/TransactionsScreen');
const { TransactionScreen } = await import('~/components/finance/TransactionScreen');
const { NewTransactionScreen } = await import('~/components/finance/NewTransactionScreen');

setUpFinanceApi();

const type = (testID: string, value: string) =>
  fireEvent.change(screen.getByTestId(testID), { target: { value } });
const row = (id: string) => screen.findByTestId(`finance-transaction-row-${id}`);

describe('transactions list', () => {
  it('groups by day, captions the category and account, and opens a row', async () => {
    renderScreen(<TransactionsScreen />);
    expect((await row('tx-1')).textContent).toBe('Coffee-$4.50Uncategorized · Checking');
    expect((await row('tx-2')).textContent).toBe('Acme Payroll$2,500.00Income · Checking');
    expect(screen.getByText(/Dec 30/)).toBeTruthy();
    expect(screen.getByText(/Dec 29/)).toBeTruthy();
    fireEvent.click(await row('tx-1'));
    expect(router.push).toHaveBeenCalledWith('/(protected)/finance/transactions/tx-1');
  });

  it('loads the next page at the end, and offers a retry when that fails', async () => {
    server.use(
      transactionList((query) =>
        query.get('cursor')
          ? transactionPage([payroll])
          : transactionPage([coffee], { filteredCount: 2, nextCursor: 'next' }),
      ),
    );
    renderScreen(<TransactionsScreen />);
    await row('tx-1');
    server.use(get('/api/finance/transactions/list', {}, 500));
    fireEvent.click(screen.getByTestId('list-end'));
    const retry = await screen.findByTestId('transactions-list-more-retry');
    server.use(transactionList(() => transactionPage([payroll])));
    fireEvent.click(retry);
    await row('tx-2');
    expect(listQueries.at(-1)?.get('cursor')).toBe('next');
  });

  it('shows failures with a retry, and says when nothing matches', async () => {
    server.use(get('/api/finance/transactions/list', { data: 'broken' }));
    renderScreen(<TransactionsScreen />);
    await screen.findByText('Transactions unavailable');
    server.use(transactionList(() => transactionPage([])));
    fireEvent.click(screen.getByText('Try again'));
    await screen.findByText('No transactions yet');
    type('transactions-search', 'zzz');
    await waitFor(() => expect(listQueries.at(-1)?.get('search')).toBe('zzz'));
    await screen.findByText('No matches');
  });

  it('sends every filter, and each chip takes its own off', async () => {
    renderScreen(<TransactionsScreen />);
    await row('tx-1');
    fireEvent.click(screen.getByTestId('transactions-filter'));
    fireEvent.click(screen.getByTestId('transaction-filter-sort'));
    chooseAction('Biggest');
    fireEvent.click(screen.getByTestId('transaction-filter-type'));
    chooseAction('Expense');
    fireEvent.click(screen.getByTestId('transaction-filter-status'));
    chooseAction('Uncategorized');
    fireEvent.click(screen.getByTestId('transaction-filter-account'));
    fireEvent.click(screen.getByTestId('transaction-filter-accounts-option-acct-c'));
    fireEvent.click(screen.getByTestId('transaction-filter-accounts-option-acct-s'));
    fireEvent.click(screen.getByTestId('transaction-filter-accounts-action'));
    fireEvent.click(screen.getByTestId('transaction-filter-tag'));
    fireEvent.click(screen.getByTestId('transaction-filter-tags-option-tag-work'));
    fireEvent.click(screen.getByTestId('transaction-filter-from'));
    fireEvent.click(screen.getByTestId('transaction-filter-from'));
    type('transaction-filter-min', '1,000');
    await waitFor(() => expect(listQueries.at(-1)?.get('min')).toBe('1000'));
    const query = listQueries.at(-1);
    expect(query?.getAll('accountIds')).toEqual(['acct-c', 'acct-s']);
    expect(Object.fromEntries(query ?? [])).toMatchObject({
      dateFrom: '2026-12-24',
      sort: 'biggest',
      tagIds: 'tag-work',
      transactionType: 'expense',
      uncategorizedOnly: 'true',
    });

    fireEvent.click(screen.getByTestId('transactions-applied-sort'));
    await waitFor(() => expect(listQueries.at(-1)?.has('sort')).toBe(false));
    fireEvent.click(screen.getByTestId('transaction-filters-action'));
    await waitFor(() => expect([...(listQueries.at(-1)?.keys() ?? [])]).toEqual(['limit']));
  });

  it('opens already filtered from a link', async () => {
    route.params = { account: 'acct-c', category: 'Dining', status: 'nonsense' };
    renderScreen(<TransactionsScreen />);
    await row('tx-1');
    expect(listQueries[0]?.getAll('accountIds')).toEqual(['acct-c']);
    expect(listQueries[0]?.get('categoryName')).toBe('Dining');
    expect(await screen.findByTestId('transactions-applied-account-acct-c')).toBeTruthy();
  });

  it('points to transfers only while some are waiting', async () => {
    server.use(get('/api/finance/ledger/transfers', { pairs: [transferPair] }));
    renderScreen(<TransactionsScreen />);
    fireEvent.click(await screen.findByTestId('transactions-transfers'));
    expect(router.push).toHaveBeenCalledWith('/(protected)/finance/transactions/transfers');
  });
});

describe('selecting transactions', () => {
  async function select(...ids: string[]) {
    renderScreen(<TransactionsScreen />);
    const [first = '', ...rest] = ids;
    fireEvent.contextMenu(await row(first));
    for (const id of rest) {
      fireEvent.click(await row(id));
    }
    expect(screen.getByTestId('header-title').textContent).toBe(`${ids.length} selected`);
  }

  it('sets one category, suggesting what the merchant had before', async () => {
    await select('tx-1');
    fireEvent.click(screen.getByTestId('selection-category'));
    await waitFor(() =>
      expect(
        screen.getByTestId('selection-categories-option-cat-dining').getAttribute('aria-label'),
      ).toBe('Dining, suggested'),
    );
    fireEvent.click(screen.getByTestId('selection-categories-option-cat-dining'));
    expect(await sent('/transactions/batch')).toEqual({
      action: { action: 'category', categoryId: 'cat-dining' },
      ids: ['tx-1'],
    });
    await waitFor(() => expect(screen.queryByTestId('selection-bar')).toBeNull());
  });

  it('replaces tags starting from the ones every row shares', async () => {
    await select('tx-1');
    fireEvent.click(screen.getByTestId('selection-tags'));
    const work = screen.getByTestId('selection-tag-list-option-tag-work');
    expect(work.getAttribute('aria-selected')).toBe('true');
    fireEvent.click(work);
    fireEvent.click(screen.getByTestId('selection-tag-list-option-tag-trip'));
    fireEvent.click(screen.getByTestId('selection-tag-list-action'));
    expect(await sent('/transactions/batch')).toMatchObject({
      action: { action: 'tags', tagIds: ['tag-trip'] },
    });
  });

  it('deletes only after confirming, and keeps the selection when that fails', async () => {
    await select('tx-1', 'tx-2');
    server.use(refuse('/transactions/batch', 'The books are closed.'));
    fireEvent.click(screen.getByTestId('selection-delete'));
    expect(wasSent('/transactions/batch')).toBe(false);
    expect(alertSpy.mock.lastCall?.[0]).toBe('Delete 2 transactions?');
    confirmAlert();
    await waitFor(() =>
      expect(alertSpy).toHaveBeenLastCalledWith('Could not save', 'The books are closed.'),
    );
    expect(screen.getByTestId('header-title').textContent).toBe('2 selected');
  });

  it('asks again with the same text when a bulk note fails', async () => {
    await select('tx-1');
    server.use(refuse('/transactions/batch', 'Too long.'));
    fireEvent.click(screen.getByTestId('selection-more'));
    chooseAction('Note');
    answerPrompt('Trip with Ana');
    await waitFor(() =>
      expect(lastPrompt()).toEqual({ message: 'Too long.', title: 'Note', value: 'Trip with Ana' }),
    );
  });

  it('links two rows, moves rows, and selects everything that matches', async () => {
    server.use(
      transactionList((query) =>
        query.get('cursor')
          ? transactionPage([transferOut], { filteredCount: 3 })
          : transactionPage([coffee, payroll], { filteredCount: 3, nextCursor: 'next' }),
      ),
    );
    await select('tx-1', 'tx-2');
    fireEvent.click(screen.getByTestId('selection-more'));
    expect(actionLabels()).toContain('Link transfer');
    chooseAction('Select all 3');
    await waitFor(() => expect(screen.getByTestId('header-title').textContent).toBe('3 selected'));
    fireEvent.click(screen.getByTestId('selection-more'));
    expect(actionLabels()).not.toContain('Link transfer');
    chooseAction('Move');
    expect(screen.queryByTestId('selection-accounts-option-acct-old')).toBeNull();
    fireEvent.click(screen.getByTestId('selection-accounts-option-acct-s'));
    expect(await sent('/transactions/batch')).toEqual({
      action: { accountId: 'acct-s', action: 'move' },
      ids: ['tx-1', 'tx-2', 'tx-3'],
    });
  });
});

describe('one transaction', () => {
  function open(transaction = coffee) {
    route.params = { id: transaction.id };
    server.use(get('/api/finance/transactions/get', transaction));
    renderScreen(<TransactionScreen />);
    return screen.findByTestId('transaction-screen');
  }

  it('saves each text when it is left, and only when it changed', async () => {
    await open();
    fireEvent.blur(screen.getByTestId('transaction-description'));
    expect(wasSent('/transactions/update')).toBe(false);
    type('transaction-note', 'With Ana');
    fireEvent.blur(screen.getByTestId('transaction-note'));
    expect(await sent('/transactions/update')).toEqual({ data: { notes: 'With Ana' }, id: 'tx-1' });
  });

  it('keeps what was typed when a save fails', async () => {
    await open();
    server.use(refuse('/transactions/update', 'Try later.'));
    type('transaction-merchant', 'Blue Bottle Coffee');
    fireEvent.blur(screen.getByTestId('transaction-merchant'));
    await screen.findByText('Not saved. Try later.');
    expect(screen.getByTestId('transaction-merchant')).toHaveProperty(
      'value',
      'Blue Bottle Coffee',
    );
  });

  it('takes the suggested category in one tap', async () => {
    await open();
    fireEvent.click(await screen.findByTestId('transaction-suggestion'));
    expect(await sent('/transactions/batch')).toEqual({
      action: { action: 'category', categoryId: 'cat-dining' },
      ids: ['tx-1'],
    });
  });

  it('edits the amount, direction, date, tags and account', async () => {
    await open();
    fireEvent.click(screen.getByTestId('transaction-amount-edit'));
    answerPrompt('nope');
    await waitFor(() => expect(lastPrompt().message).toBe('Enter an amount.'));
    answerPrompt('12.30');
    expect(await sent('/transactions/update')).toMatchObject({ data: { amount: -12.3 } });

    fireEvent.click(screen.getByTestId('transaction-type'));
    chooseAction('Income');
    await waitFor(async () =>
      expect(await sent('/transactions/update')).toMatchObject({ data: { amount: 4.5 } }),
    );
    fireEvent.click(screen.getByTestId('transaction-date'));
    await waitFor(async () =>
      expect(await sent('/transactions/update')).toMatchObject({ data: { date: '2026-12-24' } }),
    );
    fireEvent.click(screen.getByTestId('transaction-tags'));
    fireEvent.click(await screen.findByTestId('transaction-tag-list-option-tag-trip'));
    fireEvent.click(screen.getByTestId('transaction-tag-list-action'));
    await waitFor(async () =>
      expect(await sent('/transactions/update')).toMatchObject({
        data: { tagIds: ['tag-work', 'tag-trip'] },
      }),
    );
    fireEvent.click(screen.getByTestId('transaction-account'));
    fireEvent.click(await screen.findByTestId('transaction-accounts-option-acct-s'));
    await waitFor(async () =>
      expect(await sent('/transactions/update')).toMatchObject({ data: { accountId: 'acct-s' } }),
    );
  });

  it('deletes after confirming and goes back', async () => {
    await open();
    fireEvent.click(screen.getByTestId('transaction-delete'));
    confirmAlert();
    expect(await sent('/transactions/batch')).toEqual({
      action: { action: 'delete' },
      ids: ['tx-1'],
    });
    await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
  });

  it('shows the other side of a transfer, and unlinks it before the amount can change', async () => {
    await open(transferOut);
    server.use(get('/api/finance/transactions/get', transferIn));
    expect(screen.queryByTestId('transaction-amount-edit')).toBeNull();
    const other = await screen.findByTestId('transaction-counterpart');
    fireEvent.click(other);
    expect(router.push).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByTestId('transaction-unlink'));
    confirmAlert();
    expect(await sent('/transactions/transfer/unlink')).toEqual({ id: 'tx-3' });
  });

  it('offers a retry when it cannot be loaded', async () => {
    route.params = { id: 'tx-1' };
    server.use(get('/api/finance/transactions/get', {}, 404));
    renderScreen(<TransactionScreen />);
    await screen.findByText('Transaction unavailable');
    server.use(get('/api/finance/transactions/get', coffee));
    fireEvent.click(screen.getByText('Try again'));
    expect((await screen.findByTestId('transaction-amount')).textContent).toBe('-$4.50');
  });
});

describe('a new transaction', () => {
  it('saves once it has an amount, a description and an account', async () => {
    renderScreen(<NewTransactionScreen />);
    const save = () => screen.getByTestId('new-transaction-save');
    type('new-transaction-amount', '4.50');
    type('new-transaction-description', ' Flat white ');
    expect(save()).toHaveProperty('disabled', true);
    await waitFor(() => {
      fireEvent.click(screen.getByTestId('new-transaction-account'));
      screen.getByTestId('new-transaction-accounts-option-acct-c');
    });
    fireEvent.click(screen.getByTestId('new-transaction-accounts-option-acct-c'));
    fireEvent.click(screen.getByTestId('new-transaction-category'));
    fireEvent.click(await screen.findByTestId('new-transaction-categories-option-cat-dining'));
    fireEvent.click(screen.getByTestId('new-transaction-date'));
    fireEvent.click(save());
    expect(await sent('/transactions/create')).toEqual({
      accountId: 'acct-c',
      amount: -4.5,
      categoryId: 'cat-dining',
      date: '2026-12-24',
      description: 'Flat white',
    });
    await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
  });

  it('starts on the account it was opened from, and keeps the form when saving fails', async () => {
    route.params = { account: 'acct-s' };
    server.use(refuse('/transactions/create', 'Account not found'));
    renderScreen(<NewTransactionScreen />);
    await within(screen.getByTestId('new-transaction-account')).findByText('Savings');
    fireEvent.click(screen.getByTestId('new-transaction-income'));
    type('new-transaction-amount', '20');
    type('new-transaction-description', 'Gift');
    fireEvent.click(screen.getByTestId('new-transaction-save'));
    expect(await sent('/transactions/create')).toMatchObject({ accountId: 'acct-s', amount: 20 });
    await screen.findByText('Not saved. Account not found');
    expect(screen.getByTestId('new-transaction-description')).toHaveProperty('value', 'Gift');
    expect(router.back).not.toHaveBeenCalled();
  });
});
