import { useMemo, type ReactElement, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';

import { hairline, useAppTheme, useStyles } from '~/components/theme';
import { GroupLabel } from '~/components/ui/screen-kit';
import { usePullToRefresh } from '~/hooks/use-pull-to-refresh';

interface GroupedSection<T> {
  data: readonly T[];
  key: string;
  title?: string;
}

type Cell<T> =
  | { key: string; kind: 'title'; title: string }
  | { first: boolean; item: T; key: string; kind: 'row'; last: boolean };

/** `RowGroup` for lists too long to render at once: the same card and hairlines, drawn per row. */
export function GroupedList<T>({
  empty,
  header,
  keyOf,
  loadingMore = false,
  onEndReached,
  onRefresh,
  renderRow,
  sections,
  testID,
}: {
  empty?: ReactElement;
  header?: ReactElement;
  keyOf: (item: T) => string;
  loadingMore?: boolean;
  onEndReached?: () => void;
  onRefresh: () => Promise<unknown>;
  renderRow: (item: T) => ReactNode;
  sections: readonly GroupedSection<T>[];
  testID: string;
}) {
  const { mutedForeground } = useAppTheme().colors;
  const pull = usePullToRefresh(onRefresh);
  const styles = useStyles((theme) => ({
    content: {
      flexGrow: 1,
      paddingBottom: 40,
      paddingHorizontal: theme.spacing['2xl'],
      paddingTop: 8,
    },
    title: { paddingBottom: 8, paddingTop: 16 },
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
    more: { paddingVertical: 16 },
  }));
  const cells = useMemo(
    () =>
      sections.flatMap(({ data, key, title }): Cell<T>[] => [
        ...(title && data.length > 0 ? [{ key, kind: 'title' as const, title }] : []),
        ...data.map((item, index) => ({
          first: index === 0,
          item,
          key: keyOf(item),
          kind: 'row' as const,
          last: index === data.length - 1,
        })),
      ]),
    [keyOf, sections],
  );
  return (
    <FlatList
      ListEmptyComponent={empty}
      ListFooterComponent={
        loadingMore ? <ActivityIndicator color={mutedForeground} style={styles.more} /> : undefined
      }
      ListHeaderComponent={header}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      data={cells}
      keyExtractor={(cell) => cell.key}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      onEndReached={onEndReached}
      refreshControl=<RefreshControl {...pull} tintColor={mutedForeground} />
      renderItem={({ item: cell }) =>
        cell.kind === 'title' ? (
          <View style={styles.title}>
            <GroupLabel>{cell.title}</GroupLabel>
          </View>
        ) : (
          <View
            style={[styles.row, cell.first ? styles.first : null, cell.last ? styles.last : null]}
          >
            {cell.first ? null : <View style={styles.divider} />}
            {renderRow(cell.item)}
          </View>
        )
      }
      showsVerticalScrollIndicator={false}
      testID={testID}
    />
  );
}
