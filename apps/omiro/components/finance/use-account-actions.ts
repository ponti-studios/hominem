import type { AccountWithTransactions } from '@hominem/rpc/finance';
import { useRouter } from 'expo-router';
import { Alert } from 'react-native';

import {
  confirmRemoval,
  errorMessage,
  promptAndSave,
  promptForText,
  showActions,
} from '~/components/ui/prompts';
import {
  useAccountLedgerBalance,
  useDeleteAccount,
  useFixBalance,
  useUpdateAccount,
} from '~/services/finance/use-finance-accounts';
import {
  getFinanceNewTransactionRoute,
  getFinanceTransactionsRoute,
} from '~/services/navigation/routes';

import { ACCOUNT_TYPES, dateToDay, formatAccountType, formatFinanceMoney } from './finance-format';
import { flipForBank, gapToBank, isDebtAccount, parseAmount } from './transactions-model';

/** Opens the sheet of everything that can be done to an account. */
export function useAccountActions(account: AccountWithTransactions) {
  const router = useRouter();
  const ledger = useAccountLedgerBalance(account.id);
  const update = useUpdateAccount(account.id);
  const remove = useDeleteAccount(account.id);
  const fixBalance = useFixBalance(account.id);
  const { archived, currencyCode, id, name } = account;
  const debt = isDebtAccount(account.accountType);

  const onError = (error: Error) => Alert.alert('Could not save', error.message);

  const confirmFix = (typed: string, held: number) => {
    const bank = parseAmount(typed);
    if (bank === null) {
      askForBalance(held, typed, 'Enter an amount.');
      return;
    }
    const target = flipForBank(bank, debt);
    const gap = gapToBank(target, held);
    if (gap === 0) {
      Alert.alert('Already matches');
      return;
    }
    const signed = `${gap > 0 ? '+' : ''}${formatFinanceMoney(gap, currencyCode)}`;
    Alert.alert('Fix balance?', `Adds an adjustment of ${signed}.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Fix',
        onPress: () =>
          fixBalance.mutate(
            { date: dateToDay(new Date()), targetBalance: target },
            { onError: (error) => askForBalance(held, typed, errorMessage(error)) },
          ),
      },
    ]);
  };

  const askForBalance = (held: number, value: string, message?: string) =>
    promptForText(
      debt ? 'Amount owed' : 'Bank balance',
      'Next',
      (typed) => confirmFix(typed, held),
      {
        keyboard: 'numbers-and-punctuation',
        message,
        value,
      },
    );

  const chooseType = () =>
    showActions(
      ACCOUNT_TYPES.map((type) => ({
        label: formatAccountType(type),
        onPress: () => update.mutate({ type }, { onError }),
      })),
      'Type',
    );

  const confirmDelete = () =>
    confirmRemoval(
      `Delete ${name}?`,
      () =>
        remove.mutate(undefined, {
          onSuccess: () => router.back(),
          onError: (error) => Alert.alert('Could not delete', error.message),
        }),
      { action: 'Delete' },
    );

  return () => {
    const held = ledger.data;
    showActions([
      ...(archived
        ? []
        : [
            {
              label: 'Add transaction',
              onPress: () => router.push(getFinanceNewTransactionRoute(id)),
            },
          ]),
      {
        label: 'Search transactions',
        onPress: () => router.push(getFinanceTransactionsRoute({ account: id })),
      },
      ...(held === undefined
        ? []
        : [
            {
              label: 'Fix balance',
              onPress: () => askForBalance(held, flipForBank(held, debt).toFixed(2)),
            },
          ]),
      {
        label: 'Rename',
        onPress: () =>
          promptAndSave('Rename account', 'Save', (next) => update.mutateAsync({ name: next }), {
            value: name,
          }),
      },
      { label: 'Change type', onPress: chooseType },
      {
        label: archived ? 'Unarchive' : 'Archive',
        onPress: () => update.mutate({ archived: !archived }, { onError }),
      },
      // Only an empty account can go; one with history is archived instead.
      ...(account.transactions.length === 0
        ? [{ destructive: true, label: 'Delete', onPress: confirmDelete }]
        : []),
    ]);
  };
}
