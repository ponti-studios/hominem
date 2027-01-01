import type { TransactionData } from '@hominem/rpc/finance';
import { NativeList, NativeListRow } from '@ponti-studios/ui/native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { EmptyState } from '~/components/ui/EmptyState';
import AppIcon, { type IconName } from '~/components/ui/icon';
import { useFinanceAccount } from '~/services/finance/use-finance-accounts';

import { formatAccountType, formatFinanceMoney, formatTransactionDay } from './finance-format';

function accountTypeIcon(accountType: string): IconName {
  switch (accountType.toLowerCase()) {
    case 'savings':
      return 'piggy.bank';
    case 'credit':
    case 'credit_card':
      return 'credit.card';
    case 'cash':
      return 'banknote';
    case 'investment':
    case 'brokerage':
      return 'chart.line';
    case 'loan':
    case 'liability':
      return 'receipt';
    default:
      return 'landmark';
  }
}

function TransactionRow({
  divider,
  transaction,
}: {
  divider: boolean;
  transaction: TransactionData;
}) {
  const styles = useStyles(() => ({
    amount: { fontVariant: ['tabular-nums'] },
  }));
  const title =
    transaction.description?.trim() || transaction.merchantName?.trim() || 'Transaction';
  return (
    <NativeListRow
      accessibilityLabel={`${title}, ${formatTransactionDay(transaction.postedOn)}, ${formatFinanceMoney(
        Number(transaction.amount),
        transaction.currencyCode,
      )}`}
      showDivider={divider}
      subtitle={formatTransactionDay(transaction.postedOn)}
      testID={`finance-transaction-row-${transaction.id}`}
      title={title}
      trailing={
        <AppText
          tone={Number(transaction.amount) < 0 ? 'foreground' : 'success'}
          variant="body"
          style={styles.amount}
        >
          {formatFinanceMoney(Number(transaction.amount), transaction.currencyCode)}
        </AppText>
      }
    />
  );
}

export function FinanceAccountScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const { colors } = useAppTheme();
  const styles = useStyles((theme) => ({
    content: {
      gap: 14,
      paddingBottom: 40,
      paddingHorizontal: theme.spacing['2xl'],
      paddingTop: 8,
    },
    center: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40 },
    hero: { alignItems: 'center', gap: 8, paddingHorizontal: 6, paddingTop: 2 },
    metaRow: {
      alignItems: 'center',
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 12,
      justifyContent: 'center',
    },
    metaItem: { alignItems: 'center', flexDirection: 'row', gap: 5 },
    balance: { alignSelf: 'stretch' },
  }));
  const { data: account, isPending, isError, error, refetch, isRefetching } = useFinanceAccount(id);

  if (isPending) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Account', headerBackButtonDisplayMode: 'minimal' }} />
        <ActivityIndicator color={colors.mutedForeground} />
      </View>
    );
  }

  if (isError || !account) {
    return (
      <EmptyState
        action={{
          label: 'Try again',
          onPress: () => {
            if (id) {
              void refetch();
            } else {
              router.back();
            }
          },
        }}
        description={error instanceof Error ? error.message : 'This account could not be loaded.'}
        icon="exclamationmark.triangle.fill"
        title="Account unavailable"
      />
    );
  }

  const transactions = account.transactions ?? [];
  const { tertiary } = colors;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl=<RefreshControl
        onRefresh={() => {
          void refetch();
        }}
        refreshing={isRefetching}
        tintColor={colors.mutedForeground}
      />
      showsVerticalScrollIndicator={false}
      testID="finance-account-screen"
    >
      <Stack.Screen options={{ title: account.name, headerBackButtonDisplayMode: 'minimal' }} />
      <View style={styles.hero}>
        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <AppIcon name={accountTypeIcon(account.accountType)} size={14} tintColor={tertiary} />
            <AppText tone="tertiary" variant="overline">
              {formatAccountType(account.accountType)}
            </AppText>
          </View>
          <View style={styles.metaItem}>
            <AppIcon name="coins" size={14} tintColor={tertiary} />
            <AppText tone="tertiary" variant="overline">
              {account.currencyCode}
            </AppText>
          </View>
          {account.archived ? (
            <View style={styles.metaItem}>
              <AppIcon name="archivebox" size={14} tintColor={tertiary} />
              <AppText tone="tertiary" variant="overline">
                Archived
              </AppText>
            </View>
          ) : null}
        </View>
        <AppText
          accessibilityRole="header"
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          numberOfLines={1}
          style={styles.balance}
          testID="finance-account-balance"
          textAlign="center"
          variant="balance"
        >
          {formatFinanceMoney(Number(account.currentBalance ?? 0), account.currencyCode)}
        </AppText>
      </View>
      {transactions.length > 0 ? (
        <NativeList accessibilityLabel="Transactions" testID="finance-account-transactions">
          {transactions.map((transaction, index) => (
            <TransactionRow divider={index > 0} key={transaction.id} transaction={transaction} />
          ))}
        </NativeList>
      ) : (
        <AppText tone="mutedForeground" variant="footnote">
          No transactions for this account yet.
        </AppText>
      )}
    </ScrollView>
  );
}
