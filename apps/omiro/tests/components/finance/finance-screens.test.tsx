// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { checking, coffee, payroll } from '../../fixtures/finance-ledger';
import { listQueries, refuse } from '../../mocks/finance-ledger-api';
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

const { FinanceAccountsScreen } = await import('~/components/finance/FinanceAccountsScreen');
const { FinanceAccountScreen } = await import('~/components/finance/FinanceAccountScreen');
const { NewAccountScreen } = await import('~/components/finance/NewAccountScreen');

setUpFinanceApi();

describe('FinanceAccountsScreen', () => {
  it('lists active accounts alphabetically and opens them', async () => {
    renderScreen(<FinanceAccountsScreen />);
    fireEvent.click(await screen.findByTestId('finance-account-row-acct-c'));
    expect(
      screen.getAllByTestId(/^finance-account-row-/).map((row) => row.getAttribute('data-testid')),
    ).toEqual(['finance-account-row-acct-c', 'finance-account-row-acct-s']);
    expect(screen.getByText('$1,234.56')).toBeTruthy();
    expect(router.push).toHaveBeenCalledWith('/(protected)/finance/accounts/acct-c');
  });

  it('keeps archived accounts behind a toggle', async () => {
    renderScreen(<FinanceAccountsScreen />);
    const toggle = await screen.findByTestId('finance-archived-toggle');
    expect(screen.queryByTestId('finance-account-row-acct-old')).toBeNull();
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Credit card · Archived')).toBeTruthy();
    fireEvent.click(toggle);
    expect(screen.queryByTestId('finance-account-row-acct-old')).toBeNull();
  });

  it('leads to every transaction and to a new account', async () => {
    renderScreen(<FinanceAccountsScreen />);
    fireEvent.click(await screen.findByTestId('finance-open-transactions'));
    expect(router.push).toHaveBeenLastCalledWith('/(protected)/finance/transactions');
    fireEvent.click(screen.getByTestId('finance-account-add'));
    expect(router.push).toHaveBeenLastCalledWith('/(protected)/finance/accounts/new');
  });

  it('shows loading, error and empty states', async () => {
    server.use(get('/api/finance/accounts/all', { accounts: 'broken' }));
    renderScreen(<FinanceAccountsScreen />);
    expect(screen.getByTestId('spinner')).toBeTruthy();
    await screen.findByText('Accounts unavailable');
    server.use(get('/api/finance/accounts/all', { accounts: [] }));
    fireEvent.click(screen.getByText('Try again'));
    await screen.findByText('No accounts yet');
    fireEvent.click(screen.getByText('Add account'));
    expect(router.push).toHaveBeenCalledWith('/(protected)/finance/accounts/new');
  });
});

describe('FinanceAccountScreen', () => {
  async function open(id = 'acct-c') {
    route.params = { id };
    renderScreen(<FinanceAccountScreen />);
    return screen.findByTestId('finance-account-balance');
  }

  async function openMenu() {
    // Fix balance appears once the books have answered.
    await waitFor(() => {
      fireEvent.click(screen.getByTestId('finance-account-menu'));
      expect(actionLabels()).toContain('Fix balance');
    });
  }

  it('shows only the balance above its own transactions', async () => {
    expect((await open()).textContent).toBe('$1,234.56');
    const row = await screen.findByTestId('finance-transaction-row-tx-1');
    expect(row.textContent).toBe('Coffee-$4.50Dec 30, 2026');
    expect(screen.queryByText('checking')).toBeNull();
    expect(screen.queryByText('USD')).toBeNull();
    expect(listQueries[0]?.getAll('accountIds')).toEqual(['acct-c']);
    fireEvent.click(row);
    expect(router.push).toHaveBeenCalledWith('/(protected)/finance/transactions/tx-1');
  });

  it('marks an archived account and offers to bring it back', async () => {
    await open('acct-old');
    expect(screen.getByText('Archived')).toBeTruthy();
    await openMenu();
    expect(actionLabels()).not.toContain('Add transaction');
    chooseAction('Unarchive');
    expect(await sent('/accounts/update')).toEqual({ archived: false, id: 'acct-old' });
  });

  it('renames and changes the type', async () => {
    await open();
    await openMenu();
    chooseAction('Rename');
    expect(lastPrompt().value).toBe('Checking');
    answerPrompt('Everyday');
    expect(await sent('/accounts/update')).toEqual({ id: 'acct-c', name: 'Everyday' });
    await openMenu();
    chooseAction('Change type');
    chooseAction('Savings');
    await waitFor(async () =>
      expect(await sent('/accounts/update')).toEqual({ id: 'acct-c', type: 'savings' }),
    );
  });

  it('shows the gap to the bank before posting what closes it', async () => {
    await open();
    await openMenu();
    chooseAction('Fix balance');
    expect(lastPrompt()).toMatchObject({ title: 'Bank balance', value: '1200.00' });
    answerPrompt('1,187.66');
    expect(alertSpy.mock.lastCall?.slice(0, 2)).toEqual([
      'Fix balance?',
      'Adds an adjustment of -$12.34.',
    ]);
    expect(wasSent('/ledger/adjustment')).toBe(false);
    confirmAlert();
    expect(await sent('/ledger/adjustment')).toMatchObject({
      accountId: 'acct-c',
      force: true,
      targetBalance: 1187.66,
    });
  });

  it('asks for what is owed on a card, and keeps the figure when posting fails', async () => {
    server.use(
      get('/api/finance/ledger/accounts/:id', { balance: -200 }),
      refuse('/ledger/adjustment', 'Books are closed.'),
    );
    await open('acct-old');
    await openMenu();
    chooseAction('Fix balance');
    expect(lastPrompt()).toMatchObject({ title: 'Amount owed', value: '200.00' });
    answerPrompt('200');
    expect(alertSpy).toHaveBeenLastCalledWith('Already matches');
    answerPrompt('250');
    confirmAlert();
    expect(await sent('/ledger/adjustment')).toMatchObject({ targetBalance: -250 });
    await waitFor(() =>
      expect(lastPrompt()).toMatchObject({ message: 'Books are closed.', value: '250' }),
    );
  });

  it('deletes an empty account after confirming, and never one with history', async () => {
    await open();
    await openMenu();
    chooseAction('Delete');
    confirmAlert();
    expect(await sent('/accounts/delete')).toEqual({ id: 'acct-c' });
    await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
  });

  it('does not offer to delete an account with transactions', async () => {
    server.use(get('/api/finance/accounts/get', { ...checking, transactions: [coffee, payroll] }));
    await open();
    await openMenu();
    expect(actionLabels()).not.toContain('Delete');
  });

  it('offers a retry on failure, and a way back without an id', async () => {
    route.params = { id: 'missing' };
    const { unmount } = renderScreen(<FinanceAccountScreen />);
    await screen.findByText('Account unavailable');
    server.use(get('/api/finance/accounts/get', checking));
    fireEvent.click(screen.getByText('Try again'));
    await screen.findByTestId('finance-account-balance');
    unmount();
    route.params = {};
    renderScreen(<FinanceAccountScreen />);
    fireEvent.click(screen.getByText('Go back'));
    expect(router.back).toHaveBeenCalledOnce();
  });
});

describe('NewAccountScreen', () => {
  it('creates an account in the currency already used', async () => {
    renderScreen(<NewAccountScreen />);
    const save = screen.getByTestId('new-account-save');
    expect(save).toHaveProperty('disabled', true);
    fireEvent.change(screen.getByTestId('new-account-name'), { target: { value: 'Rainy day ' } });
    fireEvent.click(screen.getByTestId('new-account-type'));
    chooseAction('Savings');
    await waitFor(() => expect(screen.getByText('USD')).toBeTruthy());
    fireEvent.click(save);
    expect(await sent('/accounts/create')).toEqual({
      accountType: 'savings',
      currencyCode: 'USD',
      name: 'Rainy day',
    });
    await waitFor(() => expect(router.back).toHaveBeenCalledOnce());
  });

  it('says why it could not be saved and keeps the name', async () => {
    server.use(refuse('/accounts/create', 'You already have "Checking".'));
    renderScreen(<NewAccountScreen />);
    fireEvent.change(screen.getByTestId('new-account-name'), { target: { value: 'Checking' } });
    fireEvent.click(screen.getByTestId('new-account-currency'));
    fireEvent.click(screen.getByTestId('new-account-currencies-option-EUR'));
    fireEvent.click(screen.getByTestId('new-account-save'));
    expect(await sent('/accounts/create')).toMatchObject({ currencyCode: 'EUR' });
    await screen.findByText('Not saved. You already have "Checking".');
    expect(screen.getByTestId('new-account-name')).toHaveProperty('value', 'Checking');
  });
});
