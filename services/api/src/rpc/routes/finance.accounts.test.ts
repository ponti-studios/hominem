import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FINANCE_ROUTE_USER_ID, financeTestApp } from '../../testkit/fixtures/finance-rpc';

const accountService = vi.hoisted(() => ({ getFinanceAccountList: vi.fn() }));
const database = vi.hoisted(() => ({ selectFrom: vi.fn() }));

vi.mock('@hominem/finance-services', () => accountService);
vi.mock('@hominem/db/core', () => ({ db: database }));

import { accountsRoutes } from './finance.accounts';

const createApp = () => financeTestApp('accounts', accountsRoutes);

describe('finance account routes', () => {
  beforeEach(() => accountService.getFinanceAccountList.mockReset());

  it('returns account data without Plaid connection state', async () => {
    const query = {
      selectAll: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      execute: vi.fn().mockResolvedValue([]),
    };
    database.selectFrom.mockReturnValue(query);

    const response = await createApp().request('/api/finance/accounts/all');

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ accounts: [] });
  });

  it('says which currency each account is in', async () => {
    const account = {
      id: '22222222-2222-4222-8222-222222222222',
      userId: FINANCE_ROUTE_USER_ID,
      name: 'Pounds',
      accountType: 'checking',
      currencyCode: 'GBP',
    };
    const accountQuery = {
      selectAll: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      execute: vi.fn().mockResolvedValue([account]),
    };
    const balanceQuery = {
      select: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      groupBy: vi.fn().mockReturnThis(),
      execute: vi.fn().mockResolvedValue([{ accountId: account.id, balance: 12.5 }]),
    };
    database.selectFrom.mockReturnValueOnce(accountQuery).mockReturnValueOnce(balanceQuery);

    const response = await createApp().request('/api/finance/accounts/all');

    await expect(response.json()).resolves.toEqual({
      accounts: [{ ...account, currentBalance: 12.5, archived: false, transactions: [] }],
    });
  });

  it('returns the MCP account-list object for the authenticated owner', async () => {
    const result = {
      accounts: [
        {
          id: '22222222-2222-4222-8222-222222222222',
          name: 'Everyday Checking',
          accountType: 'checking',
          currencyCode: 'USD',
          allowedCurrencies: ['USD', 'GBP'],
          lifecycleStatus: 'open',
          includeInNetWorth: true,
          balanceCents: 12345,
          provider: 'starling',
          providerAccountId: 'test-primary-uid',
          accountNumber: null,
        },
      ],
      count: 1,
      totalCount: 1,
    };
    accountService.getFinanceAccountList.mockResolvedValue(result);

    const response = await createApp().request('/api/finance/accounts/list');

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(result);
    expect(accountService.getFinanceAccountList).toHaveBeenCalledWith(FINANCE_ROUTE_USER_ID, {
      includeClosed: false,
    });
  });

  it('passes the includeClosed filter to the shared account service', async () => {
    accountService.getFinanceAccountList.mockResolvedValue({
      accounts: [],
      count: 0,
      totalCount: 0,
    });

    const response = await createApp().request('/api/finance/accounts/list?includeClosed=true');

    expect(response.status).toBe(200);
    expect(accountService.getFinanceAccountList).toHaveBeenCalledWith(FINANCE_ROUTE_USER_ID, {
      includeClosed: true,
    });
  });

  it('returns all accounts when the shared service reports more than 50', async () => {
    const accounts = Array.from({ length: 51 }, (_, index) => ({
      id: `22222222-2222-4222-8222-${String(index + 1).padStart(12, '0')}`,
      name: `Account ${index + 1}`,
      accountType: 'checking',
      currencyCode: 'USD',
      allowedCurrencies: ['USD'],
      lifecycleStatus: 'open',
      includeInNetWorth: true,
      balanceCents: 0,
      provider: null,
      providerAccountId: null,
      accountNumber: null,
    }));
    accountService.getFinanceAccountList.mockResolvedValue({
      accounts,
      count: accounts.length,
      totalCount: accounts.length,
    });

    const response = await createApp().request('/api/finance/accounts/list');

    expect(response.status).toBe(200);
    const body: { accounts: unknown[]; count: number } = await response.json();
    expect(body.accounts).toHaveLength(51);
    expect(body.count).toBe(51);
  });
});
