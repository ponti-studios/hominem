import type { TransactionData } from '@hominem/rpc/finance';
import { NativeList, NativeListRow } from '@ponti-studios/ui/native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { EmptyState } from '~/components/ui/EmptyState';
import { Surface } from '~/components/ui/surface';
import { useFinanceAccount } from '~/services/finance/use-finance-accounts';

import { formatAccountType, formatFinanceMoney, formatTransactionDay } from './finance-format';

function TransactionRow({
  divider,
  transaction,
}: {
  divider: boolean;
  transaction: TransactionData;
}) {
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
          style={{ fontVariant: ['tabular-nums'] }}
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
      gap: 16,
      paddingBottom: 40,
      paddingHorizontal: theme.spacing['2xl'],
      paddingTop: 8,
    },
    center: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40 },
    hero: { gap: 6, paddingHorizontal: 2 },
    heroRow: {
      alignItems: 'baseline',
      flexDirection: 'row',
      gap: 12,
      justifyContent: 'space-between',
    },
    heroText: { flex: 1, gap: 4 },
    sectionLabel: { paddingHorizontal: 2 },
  }));
  const { data: account, isPending, isError, error, refetch, isRefetching } = useFinanceAccount(id);

  if (isPending) {
    return (
      <View style={styles.center}>
        <Stack.Screen options={{ title: 'Account' }} />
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
      <Stack.Screen options={{ title: account.name }} />
      <Surface style={styles.hero}>
        <AppText variant="overline" tone="tertiary">
          {formatAccountType(account.accountType)}
          {account.archived ? ' · ARCHIVED' : ''}
        </AppText>
        <View style={styles.heroRow}>
          <View style={styles.heroText}>
            <AppText accessibilityRole="header" variant="title1">
              {account.name}
            </AppText>
            <AppText variant="footnote" tone="mutedForeground">
              {account.currencyCode}
            </AppText>
          </View>
          <AppText variant="title2" style={{ fontVariant: ['tabular-nums'] }}>
            {formatFinanceMoney(Number(account.currentBalance ?? 0), account.currencyCode)}
          </AppText>
        </View>
      </Surface>

      <AppText style={styles.sectionLabel} tone="mutedForeground" variant="footnote">
        {transactions.length} {transactions.length === 1 ? 'transaction' : 'transactions'}
      </AppText>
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
