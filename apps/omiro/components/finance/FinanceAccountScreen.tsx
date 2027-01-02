import type { AccountWithTransactions } from '@hominem/rpc/finance';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { EmptyState } from '~/components/ui/EmptyState';
import AppIcon from '~/components/ui/icon';
import { AppScreen, HeaderAction, ScreenStatus } from '~/components/ui/screen-kit';
import type { FinanceTransaction } from '~/services/finance/finance-schema';
import { useFinanceAccount } from '~/services/finance/use-finance-accounts';
import { useTransactionPages } from '~/services/finance/use-transactions';
import { getFinanceTransactionRoute } from '~/services/navigation/routes';

import { formatFinanceMoney, formatTransactionDay } from './finance-format';
import { TransactionList } from './TransactionList';
import { useAccountActions } from './use-account-actions';

const dayCaption = ({ postedOn }: FinanceTransaction) => formatTransactionDay(postedOn);

function AccountDetail({
  account,
  onRefresh,
}: {
  account: AccountWithTransactions;
  onRefresh: () => Promise<unknown>;
}) {
  const router = useRouter();
  const { tertiary } = useAppTheme().colors;
  const pages = useTransactionPages({ accountIds: [account.id] });
  const openActions = useAccountActions(account);
  const styles = useStyles(() => ({
    hero: { alignItems: 'center', gap: 8, paddingBottom: 14, paddingHorizontal: 6, paddingTop: 2 },
    meta: { alignItems: 'center', flexDirection: 'row', gap: 5 },
    balance: { alignSelf: 'stretch' },
  }));

  return (
    <>
      <Stack.Screen
        options={{
          title: account.name,
          headerRight: () => (
            <HeaderAction
              icon="ellipsis"
              label="Account actions"
              onPress={openActions}
              testID="finance-account-menu"
            />
          ),
        }}
      />
      <TransactionList
        caption={dayCaption}
        emptyTitle="No transactions yet"
        header={
          <View style={styles.hero}>
            {account.archived ? (
              <View style={styles.meta}>
                <AppIcon name="archivebox" size={14} tintColor={tertiary} />
                <AppText tone="tertiary" variant="overline">
                  Archived
                </AppText>
              </View>
            ) : null}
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
              {formatFinanceMoney(account.currentBalance ?? 0, account.currencyCode)}
            </AppText>
          </View>
        }
        onOpen={({ id }) => router.push(getFinanceTransactionRoute(id))}
        onRefresh={onRefresh}
        pages={pages}
        testID="finance-account-screen"
      />
    </>
  );
}

export function FinanceAccountScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const router = useRouter();
  const { data: account, error, isError, refetch } = useFinanceAccount(id);

  if (account) {
    return <AccountDetail account={account} key={account.id} onRefresh={refetch} />;
  }
  if (id && !isError) {
    return (
      <AppScreen>
        <ScreenStatus error={false} onRetry={refetch} title="Account" />
      </AppScreen>
    );
  }
  return (
    <EmptyState
      action={
        id
          ? {
              label: 'Try again',
              onPress: () => {
                void refetch();
              },
            }
          : { label: 'Go back', onPress: () => router.back() }
      }
      description={error?.message}
      icon="exclamationmark.triangle.fill"
      title="Account unavailable"
    />
  );
}
