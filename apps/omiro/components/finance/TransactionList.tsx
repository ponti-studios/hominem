import { FlashList } from '@shopify/flash-list';
import { type ReactElement, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { EmptyState } from '~/components/ui/EmptyState';
import { Column } from '~/components/ui/layout';
import { PressableRow } from '~/components/ui/pressable-row';
import { GroupLabel, ScreenStatus } from '~/components/ui/screen-kit';
import type { FinanceTransaction } from '~/services/finance/finance-schema';
import type { useTransactionPages } from '~/services/finance/use-transactions';

import { formatDayHeading } from './finance-format';
import { TransactionRow } from './TransactionRow';
import { toListItems } from './transactions-model';

interface TransactionListProps {
  byDay?: boolean;
  caption: (transaction: FinanceTransaction) => string;
  emptyTitle: string;
  /** Room under the last row for a bar over the list. */
  footerSpace?: number;
  header: ReactElement;
  onOpen: (transaction: FinanceTransaction) => void;
  onRefresh?: () => Promise<unknown>;
  onSelect?: (transaction: FinanceTransaction) => void;
  pages: ReturnType<typeof useTransactionPages>;
  /** The ticked rows, or null when rows are not being selected. */
  selected?: ReadonlySet<string> | null;
  testID: string;
}

/** Transactions that load as they are scrolled, below whatever the screen puts on top. */
export function TransactionList({
  byDay = false,
  caption,
  emptyTitle,
  footerSpace = 0,
  header,
  onOpen,
  onRefresh,
  onSelect,
  pages,
  selected = null,
  testID,
}: TransactionListProps) {
  const { mutedForeground } = useAppTheme().colors;
  const [isPulling, setIsPulling] = useState(false);
  const styles = useStyles((theme) => ({
    content: {
      paddingBottom: 40 + footerSpace,
      paddingHorizontal: theme.spacing['2xl'],
      paddingTop: 8,
    },
  }));
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isError,
    isFetchingNextPage,
    isFetchNextPageError,
    isPlaceholderData,
  } = pages;
  const items = useMemo(
    () => toListItems(data?.pages.flatMap((page) => page.data) ?? [], byDay),
    [byDay, data],
  );

  async function refresh() {
    setIsPulling(true);
    await Promise.all([pages.refetch(), onRefresh?.()]);
    setIsPulling(false);
  }

  return (
    <FlashList
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      data={items}
      extraData={selected}
      getItemType={(item) => item.kind}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      keyExtractor={(item) => (item.kind === 'day' ? item.day : item.transaction.id)}
      ListEmptyComponent={
        data ? (
          <Column paddingTop={60}>
            <EmptyState icon="dollarsign.circle" title={emptyTitle} />
          </Column>
        ) : (
          <ScreenStatus
            error={isError}
            onRetry={() => {
              void pages.refetch();
            }}
            title="Transactions unavailable"
          />
        )
      }
      ListFooterComponent={
        isFetchNextPageError ? (
          <PressableRow
            align="center"
            justify="center"
            minHeight={56}
            onPress={() => {
              void fetchNextPage();
            }}
            testID={`${testID}-more-retry`}
          >
            <AppText tone="mutedForeground" variant="footnote">
              Could not load more. Try again
            </AppText>
          </PressableRow>
        ) : isFetchingNextPage ? (
          <ActivityIndicator color={mutedForeground} style={{ paddingVertical: 20 }} />
        ) : null
      }
      ListHeaderComponent={header}
      maintainVisibleContentPosition={{ disabled: true }}
      onEndReached={() => {
        if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError && !isPlaceholderData) {
          void fetchNextPage();
        }
      }}
      onEndReachedThreshold={0.6}
      refreshControl=<RefreshControl
        onRefresh={() => {
          void refresh();
        }}
        refreshing={isPulling}
        tintColor={mutedForeground}
      />
      renderItem={({ item }) =>
        item.kind === 'day' ? (
          <DayHeading day={item.day} />
        ) : (
          <TransactionRow
            caption={caption(item.transaction)}
            first={item.first}
            last={item.last}
            onPress={onOpen}
            onSelect={onSelect}
            selected={selected ? selected.has(item.transaction.id) : undefined}
            transaction={item.transaction}
          />
        )
      }
      showsVerticalScrollIndicator={false}
      testID={testID}
    />
  );
}

function DayHeading({ day }: { day: string }) {
  return (
    <Column paddingBottom={8} paddingTop={18}>
      <GroupLabel>{formatDayHeading(day)}</GroupLabel>
    </Column>
  );
}
