import { getLocales } from 'expo-localization';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';

import { TextAction } from '~/components/ui/page-sheet';
import { errorMessage } from '~/components/ui/prompts';
import {
  AppScreen,
  ChoiceRow,
  HeaderAction,
  InputRow,
  Notice,
  RowGroup,
} from '~/components/ui/screen-kit';
import { useCreateAccount, useFinanceAccounts } from '~/services/finance/use-finance-accounts';

import { ACCOUNT_TYPES, currencyOptions, formatAccountType } from './finance-format';
import { OptionSheet } from './OptionSheet';
import { ValueRow } from './ValueRow';

const TYPE_OPTIONS = ACCOUNT_TYPES.map((value) => ({ label: formatAccountType(value), value }));

export function NewAccountScreen() {
  const router = useRouter();
  const create = useCreateAccount();
  const accounts = useFinanceAccounts();
  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<(typeof ACCOUNT_TYPES)[number]>('checking');
  const [chosenCurrency, setChosenCurrency] = useState<string>();
  const [isPicking, setIsPicking] = useState(false);

  // New accounts are usually in the currency of the ones already here.
  const used = (accounts.data ?? []).map((account) => account.currencyCode);
  const currencyCode = chosenCurrency ?? used[0] ?? getLocales()[0]?.currencyCode ?? 'USD';
  const canSave = name.trim() !== '' && !create.isPending;

  const save = () =>
    create.mutate(
      { accountType, currencyCode, name: name.trim() },
      { onSuccess: () => router.back() },
    );

  return (
    <AppScreen editor testID="new-account-screen">
      <Stack.Screen
        options={{
          headerLeft: () => (
            <HeaderAction
              icon="xmark"
              label="Cancel"
              onPress={() => router.back()}
              testID="new-account-cancel"
            />
          ),
          headerRight: () => (
            <TextAction disabled={!canSave} label="Save" onPress={save} testID="new-account-save" />
          ),
        }}
      />
      {create.isError ? <Notice>{`Not saved. ${errorMessage(create.error)}`}</Notice> : null}
      <RowGroup>
        <InputRow
          autoFocus
          onChangeText={setName}
          placeholder="Name"
          returnKeyType="done"
          testID="new-account-name"
          value={name}
        />
        <ChoiceRow
          label="Type"
          onChange={setAccountType}
          options={TYPE_OPTIONS}
          testID="new-account-type"
          value={accountType}
        />
        <ValueRow
          label="Currency"
          onPress={() => setIsPicking(true)}
          testID="new-account-currency"
          value={currencyCode}
        />
      </RowGroup>
      <OptionSheet
        onChoose={([code]) => setChosenCurrency(code)}
        onClose={() => setIsPicking(false)}
        options={currencyOptions([currencyCode, ...used])}
        selected={[currencyCode]}
        testID="new-account-currencies"
        title="Currency"
        visible={isPicking}
      />
    </AppScreen>
  );
}
