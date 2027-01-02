import type { AccountWithTransactions } from '@hominem/rpc/finance';

import type { FinanceTransaction, TransferPair } from '~/services/finance/finance-schema';

export const checking: AccountWithTransactions = {
  accountType: 'checking',
  archived: false,
  currencyCode: 'USD',
  currentBalance: 1234.56,
  id: 'acct-c',
  name: 'Checking',
  transactions: [],
  userId: 'user-1',
};

export const savings: AccountWithTransactions = {
  ...checking,
  accountType: 'savings',
  currentBalance: 5000,
  id: 'acct-s',
  name: 'Savings',
};

export const oldCard: AccountWithTransactions = {
  ...checking,
  accountType: 'credit_card',
  archived: true,
  currentBalance: -200,
  id: 'acct-old',
  name: 'Old Card',
};

export const coffee: FinanceTransaction = {
  accountId: 'acct-c',
  accountName: 'Checking',
  amount: -4.5,
  categoryId: null,
  categoryName: null,
  counterpartId: null,
  currencyCode: 'USD',
  description: 'Coffee',
  excluded: false,
  id: 'tx-1',
  merchantName: 'SQ *Blue Bottle',
  notes: null,
  pending: false,
  postedOn: '2026-12-30',
  recurring: false,
  source: null,
  tags: ['Work'],
  transactionType: 'debit',
  userId: 'user-1',
};

export const payroll: FinanceTransaction = {
  ...coffee,
  amount: 2500,
  categoryId: 'cat-income',
  categoryName: 'Income',
  description: '  ',
  id: 'tx-2',
  merchantName: 'Acme Payroll',
  postedOn: '2026-12-29',
  tags: [],
  transactionType: 'credit',
};

/** One side of a linked transfer out of Checking. */
export const transferOut: FinanceTransaction = {
  ...coffee,
  amount: -300,
  counterpartId: 'tx-4',
  description: 'To savings',
  id: 'tx-3',
  merchantName: null,
  tags: [],
  transactionType: 'transfer',
};

export const transferIn: FinanceTransaction = {
  ...transferOut,
  accountId: 'acct-s',
  accountName: 'Savings',
  amount: 300,
  counterpartId: 'tx-3',
  description: 'From checking',
  id: 'tx-4',
};

const leg = {
  accountId: 'acct-c',
  accountName: 'Checking',
  amount: -80,
  currencyCode: 'USD',
  description: 'Rent pot',
  markedTransfer: true,
  postedOn: '2026-12-20',
  transactionId: 'tx-out',
};

export const transferPair: TransferPair = {
  absoluteAmount: 80,
  from: leg,
  to: {
    ...leg,
    accountId: 'acct-s',
    accountName: 'Savings',
    amount: 80,
    description: null,
    markedTransfer: false,
    transactionId: 'tx-in',
  },
};
