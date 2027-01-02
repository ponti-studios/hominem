import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { useStyles } from '~/components/theme';
import { TextAction } from '~/components/ui/page-sheet';
import { errorMessage } from '~/components/ui/prompts';
import {
  AppScreen,
  DateRow,
  HeaderAction,
  InputRow,
  Notice,
  RowGroup,
  Segmented,
} from '~/components/ui/screen-kit';
import { TextField } from '~/components/ui/text-field';
import { useFinanceAccounts } from '~/services/finance/use-finance-accounts';
import { useCreateTransaction, useTransactionOptions } from '~/services/finance/use-transactions';

import { dateToDay } from './finance-format';
import { OptionSheet } from './OptionSheet';
import { parseAmount } from './transactions-model';
import { ValueRow } from './ValueRow';

type Direction = 'expense' | 'income';

export function NewTransactionScreen() {
  const router = useRouter();
  const { account: fromAccount } = useLocalSearchParams<{ account?: string }>();
  const create = useCreateTransaction();
  const accounts = useFinanceAccounts();
  const options = useTransactionOptions();
  const [direction, setDirection] = useState<Direction>('expense');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(() => new Date());
  const [note, setNote] = useState('');
  const [accountId, setAccountId] = useState(fromAccount);
  const [categoryId, setCategoryId] = useState<string>();
  const [picking, setPicking] = useState<'account' | 'category' | null>(null);
  const styles = useStyles((theme) => ({
    amount: {
      ...theme.textVariants.balance,
      backgroundColor: 'transparent',
      lineHeight: undefined,
      minHeight: 72,
    },
  }));

  const openAccounts = (accounts.data ?? []).filter(({ archived }) => !archived);
  const account =
    openAccounts.find(({ id }) => id === accountId) ??
    (openAccounts.length === 1 ? openAccounts[0] : undefined);
  const category = options.data?.categories.find(({ id }) => id === categoryId);
  const size = Math.abs(parseAmount(amount) ?? 0);
  const name = description.trim();
  const canSave = size > 0 && name !== '' && account !== undefined && !create.isPending;
  const closePicker = () => setPicking(null);

  function save() {
    if (!canSave) {
      return;
    }
    create.mutate(
      {
        accountId: account.id,
        amount: direction === 'expense' ? -size : size,
        date: dateToDay(date),
        description: name,
        ...(category ? { categoryId: category.id } : {}),
        ...(note.trim() ? { notes: note.trim() } : {}),
      },
      {
        onSuccess: () => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          router.back();
        },
      },
    );
  }

  const choice = (label: string, value: string | undefined, onPress: () => void) => (
    <ValueRow
      label={label}
      onPress={onPress}
      testID={`new-transaction-${label.toLowerCase()}`}
      value={value ?? 'Choose'}
    />
  );

  return (
    <AppScreen editor testID="new-transaction-screen">
      <Stack.Screen
        options={{
          headerLeft: () => (
            <HeaderAction
              icon="xmark"
              label="Cancel"
              onPress={() => router.back()}
              testID="new-transaction-cancel"
            />
          ),
          headerRight: () => (
            <TextAction
              disabled={!canSave}
              label="Save"
              onPress={save}
              testID="new-transaction-save"
            />
          ),
        }}
      />
      <TextField
        accessibilityLabel="Amount"
        autoFocus
        focusBorder={false}
        keyboardType="decimal-pad"
        onChangeText={setAmount}
        placeholder="0.00"
        style={styles.amount}
        testID="new-transaction-amount"
        value={amount}
      />
      <Segmented
        onChange={setDirection}
        options={[
          { key: 'expense', label: 'Expense', testID: 'new-transaction-expense' },
          { key: 'income', label: 'Income', testID: 'new-transaction-income' },
        ]}
        value={direction}
      />
      {create.isError ? <Notice>{`Not saved. ${errorMessage(create.error)}`}</Notice> : null}
      <RowGroup>
        <InputRow
          onChangeText={setDescription}
          placeholder="Description"
          returnKeyType="done"
          testID="new-transaction-description"
          value={description}
        />
        {choice('Account', account?.name, () => setPicking('account'))}
        {choice('Category', category?.name, () => setPicking('category'))}
        <DateRow
          clearable={false}
          label="Date"
          onChange={(next) => next && setDate(next)}
          testID="new-transaction-date"
          value={date}
        />
      </RowGroup>
      <RowGroup>
        <InputRow
          multiline
          onChangeText={setNote}
          placeholder="Note"
          testID="new-transaction-note"
          value={note}
        />
      </RowGroup>
      <OptionSheet
        onChoose={([id]) => setAccountId(id)}
        onClose={closePicker}
        options={openAccounts}
        selected={account ? [account.id] : []}
        testID="new-transaction-accounts"
        title="Account"
        visible={picking === 'account'}
      />
      <OptionSheet
        onChoose={([id]) => setCategoryId(id)}
        onClose={closePicker}
        options={options.data?.categories ?? []}
        selected={category ? [category.id] : []}
        testID="new-transaction-categories"
        title="Category"
        visible={picking === 'category'}
      />
    </AppScreen>
  );
}
