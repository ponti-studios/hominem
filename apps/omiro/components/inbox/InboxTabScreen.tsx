import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RootHeader } from '~/components/navigation/root-header';
import { useAppTheme, useStyles } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import { TextField } from '~/components/ui/text-field';
import { useInboxStreamItems } from '~/services/inbox/use-inbox-stream-items';
import { ARCHIVED_CHATS_ROUTE } from '~/services/navigation/routes';
import { useSpotlightIndex } from '~/services/system/spotlight';
import t from '~/translations';

import { InboxStreamItem } from './InboxStreamItem';
import type { InboxStreamItemData } from './InboxStreamItem.types';
import { filterStreamItems, getEnteringItemIds } from './stream-rows';
import { StreamEmptyState } from './StreamEmptyState';
import { StreamLoadError } from './StreamLoadError';
import { StreamSearchEmpty } from './StreamSearchEmpty';
import { StreamSkeleton } from './StreamSkeleton';

export type InboxTabKind = 'chat' | 'note';

const MIN_ROWS_BEFORE_IDLE_PAGING = 12;

interface InboxTabScreenProps {
  kind: InboxTabKind;
}

export function InboxTabScreen({ kind }: InboxTabScreenProps) {
  const router = useRouter();
  const { search: openSearch } = useLocalSearchParams<{ search?: string }>();
  const { mutedForeground, foreground } = useAppTheme().colors;
  const { bottom: bottomInset } = useSafeAreaInsets();
  const { top: statusBarHeight } = useSafeAreaInsets();
  const inbox = useInboxStreamItems();
  const styles = useStyles((theme) => ({
    container: { flex: 1, backgroundColor: theme.colors.background, paddingTop: statusBarHeight },
    list: { flex: 1 },
    content: { paddingBottom: 16 + bottomInset },
    archived: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      height: 56,
      justifyContent: 'space-between',
      marginHorizontal: theme.spacing['2xl'],
    },
    archivedLabel: { alignItems: 'center', flexDirection: 'row', gap: 12 },
    archivedText: { ...theme.textVariants.body, color: theme.colors.foreground },
    spinner: { paddingVertical: 12 },
    header: { paddingBottom: 12, paddingHorizontal: theme.spacing['2xl'], paddingTop: 6 },
    searchLine: { borderBottomColor: theme.colors.border, borderBottomWidth: 1, marginTop: 10 },
    search: {
      backgroundColor: theme.colors.background,
      borderRadius: 0,
      fontSize: 17,
      minHeight: 44,
      paddingHorizontal: 2,
    },
  }));

  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(openSearch === '1');
  const [isPulling, setIsPulling] = useState(false);
  const isSearching = query.trim().length > 0;
  useSpotlightIndex(inbox.items);

  const searchLabel = kind === 'chat' ? t.stream.search.chats : t.stream.search.notes;

  const items = useMemo(
    () =>
      filterStreamItems(
        inbox.items.filter((item) => item.kind === kind),
        query,
      ),
    [inbox.items, kind, query],
  );

  const { fetchNextPage, hasNextPage, isFetchingNextPage, isInitialLoading } = inbox;
  useEffect(() => {
    if (
      !isInitialLoading &&
      hasNextPage &&
      !isFetchingNextPage &&
      (isSearching || items.length < MIN_ROWS_BEFORE_IDLE_PAGING)
    ) {
      void fetchNextPage();
    }
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, isInitialLoading, isSearching, items.length]);

  const [entry, setEntry] = useState<{
    source: InboxStreamItemData[];
    filtered: InboxStreamItemData[];
    seen: ReadonlySet<string>;
    entering: ReadonlySet<string>;
  } | null>(null);
  if (
    !inbox.isInitialLoading &&
    (entry === null || entry.source !== inbox.items || entry.filtered !== items)
  ) {
    const seen = new Set(entry?.seen);
    const entering = getEnteringItemIds(items, entry?.seen ?? new Set<string>());
    for (const item of inbox.items) {
      seen.add(item.id);
    }
    setEntry({ source: inbox.items, filtered: items, seen, entering });
  }
  const enteringIds: ReadonlySet<string> = entry?.entering ?? new Set<string>();

  const renderItem = useCallback<ListRenderItem<InboxStreamItemData>>(
    ({ item, index }) => (
      <InboxStreamItem
        isNew={enteringIds.has(item.id)}
        item={item}
        number={kind === 'note' ? index + 1 : undefined}
      />
    ),
    [enteringIds, kind],
  );

  const header = (
    <View style={styles.header}>
      <RootHeader
        label={kind === 'chat' ? t.sidebar.allChats : t.sidebar.allNotes}
        onBack={() => router.back()}
        search={{
          label: searchLabel,
          open: searchOpen,
          testID: `${kind}-search-button`,
          onPress: () => {
            if (searchOpen) {
              setQuery('');
              setSearchOpen(false);
            } else {
              setSearchOpen(true);
            }
          },
        }}
      />
      {searchOpen ? (
        <View style={styles.searchLine}>
          <TextField
            accessibilityLabel={searchLabel}
            autoCorrect={false}
            autoFocus
            clearButtonMode="while-editing"
            focusBorder={false}
            onChangeText={setQuery}
            placeholder={searchLabel}
            returnKeyType="search"
            style={styles.search}
            testID={`${kind}-search`}
            value={query}
          />
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={styles.container} testID={`${kind}-tab-screen`}>
      {header}
      {inbox.isRefreshing && !isPulling ? (
        <ActivityIndicator style={styles.spinner} testID={`${kind}-refreshing`} />
      ) : null}
      <FlashList
        style={styles.list}
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="never"
        data={items}
        keyExtractor={(item) => item.id}
        maintainVisibleContentPosition={{ disabled: true }}
        keyboardDismissMode="on-drag"
        ListEmptyComponent={
          inbox.isInitialLoading ? (
            <StreamSkeleton />
          ) : inbox.error && inbox.items.length === 0 ? (
            <StreamLoadError
              onRetry={() => {
                void inbox.refetch();
              }}
            />
          ) : isSearching ? (
            <StreamSearchEmpty query={query.trim()} />
          ) : (
            <StreamEmptyState kind={kind} />
          )
        }
        onEndReached={() => {
          if (inbox.hasNextPage && !inbox.isFetchingNextPage) {
            void inbox.fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.4}
        ListFooterComponent={
          <>
            {inbox.isFetchingNextPage ? (
              <ActivityIndicator style={styles.spinner} testID={`${kind}-loading-more`} />
            ) : null}
            {kind === 'chat' && !isSearching ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push(ARCHIVED_CHATS_ROUTE)}
                style={styles.archived}
                testID="chat-archived-link"
              >
                <View style={styles.archivedLabel}>
                  <AppIcon name="archivebox" size={18} tintColor={mutedForeground} />
                  <Text style={styles.archivedText}>{t.sidebar.archived}</Text>
                </View>
                <AppIcon name="chevron.right" size={14} tintColor={foreground} />
              </Pressable>
            ) : null}
          </>
        }
        refreshControl=<RefreshControl
          refreshing={isPulling}
          onRefresh={() => {
            setIsPulling(true);
            void inbox.refetch().finally(() => setIsPulling(false));
          }}
        />
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}
