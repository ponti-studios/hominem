// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const params: { id?: string | string[] } = { id: 'acct-c' };
  return {
    back: vi.fn(),
    params,
    push: vi.fn(),
    useFinanceAccount: vi.fn(),
    useFinanceAccounts: vi.fn(),
  };
});

vi.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mocks.params,
  useRouter: () => ({ back: mocks.back, push: mocks.push }),
}));
vi.mock(
  '@ponti-studios/ui/native',
  async () => (await import('../../mocks/native')).nativeListModuleMock,
);
vi.mock('react-native', () => ({
  ActivityIndicator: ({ color }: { color?: string }) => (
    <div data-color={color} data-testid="spinner" />
  ),
  Pressable: ({
    accessibilityLabel,
    accessibilityState,
    children,
    onPress,
    testID,
  }: {
    accessibilityLabel?: string;
    accessibilityState?: { expanded?: boolean };
    children: React.ReactNode;
    onPress?: () => void;
    testID?: string;
  }) => (
    <button
      aria-expanded={accessibilityState?.expanded}
      aria-label={accessibilityLabel}
      data-testid={testID}
      onClick={onPress}
    >
      {children}
    </button>
  ),
  RefreshControl: () => null,
  ScrollView: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
  View: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
}));
vi.mock('~/components/theme', async () => (await import('../../mocks/theme')).themeModuleMock);
vi.mock('~/components/ui/icon', () => ({
  default: ({ name }: { name: string }) => <span data-testid={`icon-${name}`} />,
}));
vi.mock('~/components/ui/EmptyState', () => ({
  EmptyState: ({
    action,
    description,
    title,
  }: {
    action?: { label: string; onPress: () => void };
    description?: string;
    title: string;
  }) => (
    <div>
      <h2>{title}</h2>
      {description ? <p>{description}</p> : null}
      {action ? <button onClick={action.onPress}>{action.label}</button> : null}
    </div>
  ),
}));
vi.mock('~/services/finance/use-finance-accounts', () => ({
  useFinanceAccount: mocks.useFinanceAccount,
  useFinanceAccounts: mocks.useFinanceAccounts,
}));

const { FinanceAccountsScreen } = await import('~/components/finance/FinanceAccountsScreen');
const { FinanceAccountScreen } = await import('~/components/finance/FinanceAccountScreen');

const checking = {
  accountType: 'checking',
  archived: false,
  currencyCode: 'USD',
  currentBalance: 1234.56,
  id: 'acct-c',
  name: 'Checking',
  transactions: [],
  userId: 'user-1',
};
const savings = {
  ...checking,
  accountType: 'savings',
  currentBalance: 5000,
  id: 'acct-s',
  name: 'Savings',
};
const oldCard = {
  ...checking,
  accountType: 'credit_card',
  archived: true,
  currentBalance: -200,
  id: 'acct-old',
  name: 'Old Card',
};

function queryResult(overrides: Record<string, unknown> = {}) {
  return {
    data: undefined,
    error: null,
    isError: false,
    isPending: false,
    isRefetching: false,
    refetch: vi.fn(),
    ...overrides,
  };
}

describe('FinanceAccountsScreen', () => {
  beforeEach(() => {
    mocks.useFinanceAccounts.mockReturnValue(queryResult({ data: [savings, checking] }));
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('lists active accounts alphabetically and opens their detail route', () => {
    render(<FinanceAccountsScreen />);

    expect(screen.queryByText('2 accounts')).toBeNull();
    expect(
      screen.getAllByTestId(/^finance-account-row-/).map((row) => row.getAttribute('data-testid')),
    ).toEqual(['finance-account-row-acct-c', 'finance-account-row-acct-s']);
    expect(screen.getByText('$1,234.56')).toBeTruthy();
    expect(screen.getAllByText('Checking').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Savings').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByTestId('finance-account-row-acct-c'));
    expect(mocks.push).toHaveBeenCalledWith('/(protected)/finance/accounts/acct-c');
  });

  it('keeps archived accounts behind a toggle', () => {
    mocks.useFinanceAccounts.mockReturnValue(queryResult({ data: [savings, checking, oldCard] }));
    render(<FinanceAccountsScreen />);

    expect(screen.queryByTestId('finance-account-row-acct-old')).toBeNull();
    const toggle = screen.getByTestId('finance-archived-toggle');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('finance-account-row-acct-old')).toBeTruthy();
    expect(screen.getByText('Credit card · Archived')).toBeTruthy();

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByTestId('finance-account-row-acct-old')).toBeNull();
  });

  it('shows loading, error and empty states', () => {
    const refetch = vi.fn();
    mocks.useFinanceAccounts.mockReturnValueOnce(queryResult({ isPending: true }));
    const { rerender } = render(<FinanceAccountsScreen />);
    expect(screen.getByTestId('spinner')).toBeTruthy();

    mocks.useFinanceAccounts.mockReturnValue(
      queryResult({ error: new Error('Network down'), isError: true, refetch }),
    );
    rerender(<FinanceAccountsScreen />);
    expect(screen.getByText('Accounts unavailable')).toBeTruthy();
    expect(screen.getByText('Network down')).toBeTruthy();
    fireEvent.click(screen.getByText('Try again'));
    expect(refetch).toHaveBeenCalledOnce();

    mocks.useFinanceAccounts.mockReturnValue(queryResult({ data: [] }));
    rerender(<FinanceAccountsScreen />);
    expect(screen.getByText('No accounts yet')).toBeTruthy();
  });
});

describe('FinanceAccountScreen', () => {
  const transactions = [
    {
      accountId: 'acct-c',
      amount: -4.5,
      currencyCode: 'USD',
      description: 'Coffee',
      id: 'tx-1',
      merchantName: null,
      postedOn: '2026-12-30',
      userId: 'user-1',
    },
    {
      accountId: 'acct-c',
      amount: 2500,
      currencyCode: 'USD',
      description: '  ',
      id: 'tx-2',
      merchantName: 'Acme Payroll',
      postedOn: '2026-12-29',
      userId: 'user-1',
    },
  ];

  beforeEach(() => {
    mocks.params = { id: 'acct-c' };
    mocks.useFinanceAccount.mockReturnValue(queryResult({ data: { ...checking, transactions } }));
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders the account summary and its transactions', () => {
    render(<FinanceAccountScreen />);

    expect(mocks.useFinanceAccount).toHaveBeenCalledWith('acct-c');
    expect(screen.queryByText('checking')).toBeNull();
    expect(screen.queryByText('USD')).toBeNull();
    expect(screen.queryByTestId('icon-landmark')).toBeNull();
    expect(screen.queryByTestId('icon-coins')).toBeNull();
    expect(screen.getByTestId('finance-account-balance').textContent).toBe('$1,234.56');
    expect(screen.queryByText('2 transactions')).toBeNull();
    expect(screen.getByText('Coffee')).toBeTruthy();
    expect(screen.getByText('Dec 30, 2026')).toBeTruthy();
    expect(screen.getByText('-$4.50')).toBeTruthy();
    expect(screen.getByText('Acme Payroll')).toBeTruthy();
    expect(screen.getByText('$2,500.00')).toBeTruthy();
  });

  it('marks an archived account without showing type or currency', () => {
    mocks.useFinanceAccount.mockReturnValue(
      queryResult({ data: { ...savings, archived: true, transactions: [] } }),
    );
    render(<FinanceAccountScreen />);

    expect(screen.getByTestId('icon-archivebox')).toBeTruthy();
    expect(screen.getByText('Archived')).toBeTruthy();
    expect(screen.queryByText('savings')).toBeNull();
    expect(screen.queryByText('USD')).toBeNull();
    expect(screen.queryByTestId('icon-piggy.bank')).toBeNull();
  });

  it('shows an empty transaction state', () => {
    mocks.useFinanceAccount.mockReturnValue(
      queryResult({ data: { ...checking, transactions: [] } }),
    );
    render(<FinanceAccountScreen />);

    expect(screen.getByText('No transactions for this account yet.')).toBeTruthy();
  });

  it('goes back when a missing id cannot be loaded', () => {
    mocks.params = {};
    mocks.useFinanceAccount.mockReturnValue(
      queryResult({ error: new Error('Missing account id'), isError: true }),
    );
    render(<FinanceAccountScreen />);

    expect(mocks.useFinanceAccount).toHaveBeenCalledWith(undefined);
    fireEvent.click(screen.getByText('Try again'));
    expect(mocks.back).toHaveBeenCalledOnce();
  });

  it('offers a retry on failure', () => {
    const refetch = vi.fn();
    mocks.useFinanceAccount.mockReturnValue(
      queryResult({ error: new Error('Forbidden'), isError: true, refetch }),
    );
    render(<FinanceAccountScreen />);

    expect(screen.getByText('Account unavailable')).toBeTruthy();
    expect(screen.getByText('Forbidden')).toBeTruthy();
    fireEvent.click(screen.getByText('Try again'));
    expect(refetch).toHaveBeenCalledOnce();
  });
});
