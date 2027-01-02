import { Stack } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';

import { hairline, useAppTheme, useStyles } from '~/components/theme';
import { Button } from '~/components/ui/button';
import { EmptyState } from '~/components/ui/EmptyState';
import type { IconName } from '~/components/ui/icon';
import { Column } from '~/components/ui/layout';
import { HeaderAction, Notice, ScreenStatus } from '~/components/ui/screen-kit';
import { usePullToRefresh } from '~/hooks/use-pull-to-refresh';

import {} from './career-kit';

interface ListQuery<T> {
  data: T[] | undefined;
  fetchNextPage?: () => unknown;
  hasNextPage?: boolean;
  isError: boolean;
  isFetchingNextPage?: boolean;
  isFetchNextPageError?: boolean;
  refetch: () => Promise<unknown>;
}

/** The rows of one career list in a single container, drawn as they scroll into view. */
export function CareerList<T extends { id: string }>({
  add,
  empty,
  header,
  query,
  renderRow,
  testID,
  unavailable,
}: {
  add: { label: string; onPress: () => void; testID: string };
  empty: { icon: IconName; title: string };
  header?: ReactNode;
  query: ListQuery<T>;
  renderRow: (item: T) => ReactNode;
  testID: string;
  unavailable: string;
}) {
  const { mutedForeground } = useAppTheme().colors;
  const { onRefresh, refreshing } = usePullToRefresh(query.refetch);
  const styles = useStyles((theme) => ({
    content: {
      flexGrow: 1,
      paddingBottom: 40,
      paddingHorizontal: theme.spacing['2xl'],
      paddingTop: 8,
    },
    row: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderCurve: 'continuous',
      borderLeftWidth: hairline,
      borderRightWidth: hairline,
      overflow: 'hidden',
    },
    first: {
      borderTopLeftRadius: theme.borderRadii.lg,
      borderTopRightRadius: theme.borderRadii.lg,
      borderTopWidth: hairline,
    },
    last: {
      borderBottomLeftRadius: theme.borderRadii.lg,
      borderBottomRightRadius: theme.borderRadii.lg,
      borderBottomWidth: hairline,
    },
    divider: { backgroundColor: theme.colors.border, height: hairline, marginLeft: 14 },
  }));
  const { data = [], fetchNextPage, hasNextPage, isFetchingNextPage, isFetchNextPageError } = query;
  const loadMore = () => {
    void fetchNextPage?.();
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderAction label={add.label} onPress={add.onPress} testID={add.testID} />
          ),
        }}
      />
      <FlatList
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        data={data}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          query.data ? (
            <EmptyState
              action={{ label: add.label, onPress: add.onPress }}
              icon={empty.icon}
              title={empty.title}
            />
          ) : (
            <ScreenStatus
              error={query.isError}
              onRetry={() => {
                void query.refetch();
              }}
              title={unavailable}
            />
          )
        }
        ListFooterComponent={
          isFetchingNextPage ? (
            <Column paddingVertical={20}>
              <ActivityIndicator color={mutedForeground} />
            </Column>
          ) : isFetchNextPageError ? (
            <Column paddingVertical={20}>
              <Button
                label="Load more"
                onPress={loadMore}
                testID={`${testID}-more`}
                variant="secondary"
              />
            </Column>
          ) : undefined
        }
        ListHeaderComponent={
          data.length > 0 ? (
            <Column gap={14} paddingBottom={header ? 14 : 0}>
              {query.isError && !isFetchNextPageError ? <Notice>{unavailable}</Notice> : null}
              {header}
            </Column>
          ) : undefined
        }
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) {
            loadMore();
          }
        }}
        refreshControl=<RefreshControl
          onRefresh={onRefresh}
          refreshing={refreshing}
          tintColor={mutedForeground}
        />
        renderItem={({ index, item }) => (
          <View
            style={[
              styles.row,
              index === 0 ? styles.first : null,
              index === data.length - 1 ? styles.last : null,
            ]}
          >
            {index > 0 ? <View style={styles.divider} /> : null}
            {renderRow(item)}
          </View>
        )}
        showsVerticalScrollIndicator={false}
        testID={testID}
      />
    </>
  );
}
