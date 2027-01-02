import * as Haptics from 'expo-haptics';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Alert, Switch } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { ControlRow } from '~/components/ui/control-row';
import { Column } from '~/components/ui/layout';
import { PressableScale } from '~/components/ui/pressable-scale';
import { confirmRemoval, errorMessage, promptAndSave } from '~/components/ui/prompts';
import {
  AppScreen,
  ChoiceRow,
  DateRow,
  GroupRow,
  HeaderAction,
  Notice,
  RowGroup,
  ScreenStatus,
} from '~/components/ui/screen-kit';
import type { FinanceTransaction } from '~/services/finance/finance-schema';
import { useFinanceAccounts } from '~/services/finance/use-finance-accounts';
import {
  useBatchTransactions,
  useEditTransaction,
  useMerchantRules,
  useTransaction,
  useTransactionOptions,
  type TransactionChange,
} from '~/services/finance/use-transactions';
import { useUnlinkTransfer } from '~/services/finance/use-transfers';
import { getFinanceTransactionRoute } from '~/services/navigation/routes';

import { dateToDay, dayToDate, formatFinanceMoney } from './finance-format';
import { OptionSheet } from './OptionSheet';
import { SavedInputRow } from './SavedInputRow';
import {
  categoryLabel,
  isFixedCategory,
  parseAmount,
  suggestCategory,
  transactionTitle,
} from './transactions-model';
import { ValueRow } from './ValueRow';

const DIRECTIONS = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
] as const;

const sentenceCase = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

function Amount({
  onSave,
  transaction,
}: {
  onSave: ((amount: number) => Promise<unknown>) | null;
  transaction: FinanceTransaction;
}) {
  const styles = useStyles(() => ({ amount: { alignSelf: 'stretch' } }));
  const { amount, currencyCode } = transaction;
  const figure: ReactNode = (
    <AppText
      accessibilityRole="header"
      adjustsFontSizeToFit
      minimumFontScale={0.5}
      numberOfLines={1}
      style={styles.amount}
      testID="transaction-amount"
      textAlign="center"
      tone={amount < 0 ? 'foreground' : 'success'}
      variant="balance"
    >
      {formatFinanceMoney(amount, currencyCode)}
    </AppText>
  );
  if (!onSave) {
    return figure;
  }
  return (
    <PressableScale
      accessibilityHint="Edits the amount"
      accessibilityLabel={`Amount, ${formatFinanceMoney(amount, currencyCode)}`}
      onPress={() =>
        promptAndSave(
          'Amount',
          'Save',
          async (typed) => {
            const size = parseAmount(typed);
            if (!size) {
              throw new Error('Enter an amount.');
            }
            // The size is typed; which way the money went is its own row.
            await onSave(amount < 0 ? -Math.abs(size) : Math.abs(size));
          },
          { keyboard: 'decimal-pad', value: String(Math.abs(amount)) },
        )
      }
      testID="transaction-amount-edit"
    >
      {figure}
    </PressableScale>
  );
}

function TransferGroup({ transaction }: { transaction: FinanceTransaction }) {
  const router = useRouter();
  const unlink = useUnlinkTransfer();
  const { data: other } = useTransaction(transaction.counterpartId);
  return (
    <RowGroup title="Transfer">
      {other ? (
        <ValueRow
          label={transaction.amount < 0 ? 'To' : 'From'}
          onPress={() => router.push(getFinanceTransactionRoute(other.id))}
          testID="transaction-counterpart"
          value={other.accountName}
        />
      ) : null}
      <GroupRow
        onPress={() =>
          confirmRemoval(
            'Unlink this transfer?',
            () =>
              unlink.mutate(transaction.id, {
                onError: (error) => Alert.alert('Could not unlink', error.message),
              }),
            { action: 'Unlink' },
          )
        }
        testID="transaction-unlink"
        title="Unlink"
      />
    </RowGroup>
  );
}

function TransactionDetail({
  onRefresh,
  transaction,
}: {
  onRefresh: () => Promise<unknown>;
  transaction: FinanceTransaction;
}) {
  const router = useRouter();
  const edit = useEditTransaction(transaction.id);
  const remove = useBatchTransactions();
  const accounts = useFinanceAccounts();
  const options = useTransactionOptions();
  const rules = useMerchantRules();
  const [picking, setPicking] = useState<'account' | 'category' | 'tags' | null>(null);
  const [isPulling, setIsPulling] = useState(false);
  const closePicker = () => setPicking(null);

  // Choices show at once; typed text waits for the save, so a failure cannot undo the typing.
  const shown = edit.isPending ? { ...transaction, ...edit.variables.show } : transaction;
  const categories = options.data?.categories ?? [];
  const tags = options.data?.tags ?? [];
  const isLinked = transaction.counterpartId !== null;
  const hasDirection = !isLinked && ['debit', 'credit'].includes(transaction.transactionType);
  const suggestion =
    options.data && (!shown.categoryName || isFixedCategory(shown.categoryName))
      ? suggestCategory([transaction], rules.data ?? [], categories)
      : undefined;

  const save = (change: TransactionChange) => edit.mutate(change);
  const saveAmount = (amount: number) => edit.mutateAsync({ send: { amount }, show: { amount } });
  const saveCategory = (categoryId: string | undefined) => {
    const category = categories.find(({ id }) => id === categoryId);
    if (category) {
      void Haptics.selectionAsync();
      save({
        send: { categoryId: category.id },
        show: { categoryId: category.id, categoryName: category.name },
      });
    }
  };

  return (
    <AppScreen
      editor
      onRefresh={() => {
        setIsPulling(true);
        void onRefresh().finally(() => setIsPulling(false));
      }}
      refreshing={isPulling}
      testID="transaction-screen"
    >
      <Stack.Screen
        options={{
          title: transactionTitle(transaction),
          headerRight: () => (
            <HeaderAction
              icon="trash"
              label="Delete transaction"
              onPress={() =>
                confirmRemoval(
                  'Delete this transaction?',
                  () =>
                    remove.mutate(
                      { action: { action: 'delete' }, ids: [transaction.id] },
                      {
                        onSuccess: () => router.back(),
                        onError: (error) => Alert.alert('Could not delete', error.message),
                      },
                    ),
                  { action: 'Delete' },
                )
              }
              testID="transaction-delete"
            />
          ),
        }}
      />
      <Column gap={4} paddingBottom={6} paddingTop={2}>
        <Amount onSave={isLinked ? null : saveAmount} transaction={shown} />
        {transaction.pending ? (
          <AppText textAlign="center" tone="mutedForeground" variant="footnote">
            Pending
          </AppText>
        ) : null}
      </Column>

      {edit.isError ? <Notice>{`Not saved. ${errorMessage(edit.error)}`}</Notice> : null}

      <RowGroup>
        <SavedInputRow
          label="Description"
          onSave={(description) => save({ send: { description }, show: { description } })}
          placeholder="Add"
          returnKeyType="done"
          testID="transaction-description"
          value={transaction.description}
        />
        <SavedInputRow
          label="Merchant"
          onSave={(merchantName) => save({ send: { merchantName }, show: { merchantName } })}
          placeholder="Add"
          returnKeyType="done"
          testID="transaction-merchant"
          value={transaction.merchantName}
        />
      </RowGroup>

      <RowGroup>
        <ValueRow
          label="Category"
          onPress={() => setPicking('category')}
          testID="transaction-category"
          value={categoryLabel(shown.categoryName)}
        />
        {suggestion ? (
          <GroupRow
            accessibilityLabel={`Use ${suggestion.name}`}
            leading="sparkles"
            onPress={() => saveCategory(suggestion.id)}
            testID="transaction-suggestion"
            title={suggestion.name}
          />
        ) : null}
        <ValueRow
          label="Tags"
          onPress={() => setPicking('tags')}
          testID="transaction-tags"
          value={shown.tags.join(', ') || 'None'}
        />
      </RowGroup>

      <RowGroup>
        <DateRow
          clearable={false}
          label="Date"
          onChange={(date) => {
            const postedOn = date && dateToDay(date);
            if (postedOn && postedOn !== shown.postedOn.slice(0, 10)) {
              save({ send: { date: postedOn }, show: { postedOn } });
            }
          }}
          testID="transaction-date"
          value={dayToDate(shown.postedOn)}
        />
        <ValueRow
          label="Account"
          onPress={() => setPicking('account')}
          testID="transaction-account"
          value={shown.accountName}
        />
        {hasDirection ? (
          <ChoiceRow
            label="Type"
            onChange={(direction) => {
              const amount = Math.abs(shown.amount) * (direction === 'expense' ? -1 : 1);
              if (amount !== shown.amount) {
                save({ send: { amount }, show: { amount } });
              }
            }}
            options={DIRECTIONS}
            testID="transaction-type"
            value={shown.amount < 0 ? 'expense' : 'income'}
          />
        ) : (
          <ValueRow
            label="Type"
            testID="transaction-type"
            value={isLinked ? 'Transfer' : sentenceCase(transaction.transactionType)}
          />
        )}
        <ControlRow title="Excluded">
          <Switch
            accessibilityLabel="Excluded from totals"
            onValueChange={(excluded) => save({ send: { excluded }, show: { excluded } })}
            style={{ alignSelf: 'center' }}
            testID="transaction-excluded"
            value={shown.excluded}
          />
        </ControlRow>
      </RowGroup>

      <RowGroup>
        <SavedInputRow
          multiline
          onSave={(notes) => save({ send: { notes }, show: { notes } })}
          placeholder="Note"
          testID="transaction-note"
          value={transaction.notes}
        />
      </RowGroup>

      {isLinked ? <TransferGroup transaction={transaction} /> : null}

      <OptionSheet
        onChoose={([id]) => saveCategory(id)}
        onClose={closePicker}
        options={categories}
        selected={shown.categoryId ? [shown.categoryId] : []}
        suggestedId={suggestion?.id}
        testID="transaction-categories"
        title="Category"
        visible={picking === 'category'}
      />
      <OptionSheet
        doneLabel="Done"
        onChoose={(tagIds) =>
          save({
            send: { tagIds },
            show: { tags: tags.filter(({ id }) => tagIds.includes(id)).map(({ name }) => name) },
          })
        }
        onClose={closePicker}
        options={tags}
        selected={tags.filter(({ name }) => shown.tags.includes(name)).map(({ id }) => id)}
        testID="transaction-tag-list"
        title="Tags"
        visible={picking === 'tags'}
      />
      <OptionSheet
        onChoose={([accountId]) => {
          const account = accounts.data?.find(({ id }) => id === accountId);
          if (account && account.id !== shown.accountId) {
            save({
              send: { accountId: account.id },
              show: { accountId: account.id, accountName: account.name },
            });
          }
        }}
        onClose={closePicker}
        options={(accounts.data ?? []).filter(({ archived }) => !archived)}
        selected={[shown.accountId]}
        testID="transaction-accounts"
        title="Account"
        visible={picking === 'account'}
      />
    </AppScreen>
  );
}

export function TransactionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: transaction, isError, refetch } = useTransaction(id);
  if (!transaction) {
    return (
      <AppScreen>
        <ScreenStatus
          error={isError}
          onRetry={() => {
            void refetch();
          }}
          title="Transaction unavailable"
        />
      </AppScreen>
    );
  }
  return <TransactionDetail key={transaction.id} onRefresh={refetch} transaction={transaction} />;
}
