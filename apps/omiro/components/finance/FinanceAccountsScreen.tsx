import type { AccountWithTransactions } from '@hominem/rpc/finance';
import { formatCurrency } from '@hominem/utils';
import { NativeList, NativeListRow } from '@ponti-studios/ui/native';
import { Stack, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { EmptyState } from '~/components/ui/EmptyState';
import { useFinanceAccounts } from '~/services/finance/use-finance-accounts';
import { getFinanceAccountRoute } from '~/services/navigation/routes';

import { formatAccountType } from './finance-format';

function accountSubtitle(account: AccountWithTransactions) {
  const type = formatAccountType(account.accountType);
  return account.archived ? `${type} · archived` : type;
}

function sortedAccounts(accounts: readonly AccountWithTransactions[]) {
  return [...accounts].sort((a, b) => a.name.localeCompare(b.name));
}

function AccountRows({
  accounts,
  onOpen,
}: {
  accounts: readonly AccountWithTransactions[];
  onOpen: (accountId: string) => void;
}) {
  return (
    <NativeList accessibilityLabel="Accounts" testID="finance-accounts-list">
      {accounts.map((account, index) => (
        <NativeListRow
          accessibilityRole="link"
          chevron
          key={account.id}
          onPress={() => onOpen(account.id)}
          showDivider={index > 0}
          subtitle={accountSubtitle(account)}
          testID={`finance-account-row-${account.id}`}
          title={account.name}
          trailing={
            <AppText variant="body" style={{ fontVariant: ['tabular-nums'] }}>
              {formatCurrency(Number(account.currentBalance ?? 0), account.currencyCode)}
            </AppText>
          }
        />
      ))}
    </NativeList>
  );
}

export function FinanceAccountsScreen() {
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
    archivedSection: { gap: 10 },
  }));
  const {
    data: accounts = [],
    isPending,
    isError,
    error,
    refetch,
    isRefetching,
  } = useFinanceAccounts();
  const [showArchived, setShowArchived] = useState(false);

  const activeAccounts = useMemo(
    () => sortedAccounts(accounts.filter((account) => !account.archived)),
    [accounts],
  );
  const archivedAccounts = useMemo(
    () => sortedAccounts(accounts.filter((account) => account.archived)),
    [accounts],
  );
  const openAccount = (accountId: string) => router.push(getFinanceAccountRoute(accountId));

  if (isPending) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.mutedForeground} />
      </View>
    );
  }

  if (isError) {
    return (
      <EmptyState
        action={{
          label: 'Try again',
          onPress: () => {
            void refetch();
          },
        }}
        description={error instanceof Error ? error.message : 'Could not load your accounts.'}
        icon="exclamationmark.triangle.fill"
        title="Accounts unavailable"
      />
    );
  }

  if (accounts.length === 0) {
    return (
      <EmptyState
        description="Finance accounts show up here once they are connected or imported."
        icon="dollarsign.circle"
        title="No accounts yet"
      />
    );
  }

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
      testID="finance-accounts-screen"
    >
      <Stack.Screen options={{ title: 'Accounts' }} />
      <AppText variant="footnote" tone="mutedForeground">
        {activeAccounts.length} {activeAccounts.length === 1 ? 'account' : 'accounts'}
      </AppText>
      {activeAccounts.length > 0 ? (
        <AccountRows accounts={activeAccounts} onOpen={openAccount} />
      ) : null}
      {archivedAccounts.length > 0 ? (
        <View style={styles.archivedSection}>
          <AppText
            accessibilityRole="button"
            onPress={() => setShowArchived((visible) => !visible)}
            tone="mutedForeground"
            variant="footnote"
          >
            {showArchived ? 'Hide archived' : `Show archived (${archivedAccounts.length})`}
          </AppText>
          {showArchived ? <AccountRows accounts={archivedAccounts} onOpen={openAccount} /> : null}
        </View>
      ) : null}
    </ScrollView>
  );
}
