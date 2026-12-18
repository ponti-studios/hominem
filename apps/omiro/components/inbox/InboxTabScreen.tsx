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

type InboxEntry = {
  source: InboxStreamItemData[];
  filtered: InboxStreamItemData[];
  seen: ReadonlySet<string>;
  entering: ReadonlySet<string>;
};

type InboxQuery = ReturnType<typeof useInboxStreamItems>;

function useInboxTabStyles() {
  const { bottom: bottomInset } = useSafeAreaInsets();
  const { top: statusBarHeight } = useSafeAreaInsets();
  return useStyles((theme) => ({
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
}

function computeEntry(
  previous: InboxEntry | null,
  source: InboxStreamItemData[],
  filtered: InboxStreamItemData[],
): InboxEntry {
  const seen = new Set(previous?.seen);
  const entering = getEnteringItemIds(filtered, previous?.seen ?? new Set<string>());
  for (const item of source) {
    seen.add(item.id);
  }
  return { source, filtered, seen, entering };
}

function shouldFetchNextPage({
  hasNextPage,
  isFetchingNextPage,
  isInitialLoading,
  isSearching,
  itemCount,
}: {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  isInitialLoading: boolean;
  isSearching: boolean;
  itemCount: number;
}) {
  if (isInitialLoading || isFetchingNextPage || !hasNextPage) {
    return false;
  }
  return isSearching || itemCount < MIN_ROWS_BEFORE_IDLE_PAGING;
}

function InboxHeader({
  kind,
  onQueryChange,
  onSearchPress,
  query,
  searchLabel,
  searchOpen,
  styles,
}: {
  kind: InboxTabKind;
  onQueryChange: (value: string) => void;
  onSearchPress: () => void;
  query: string;
  searchLabel: string;
  searchOpen: boolean;
  styles: ReturnType<typeof useInboxTabStyles>;
}) {
  const router = useRouter();
  return (
    <View style={styles.header}>
      <RootHeader
        label={kind === 'chat' ? t.sidebar.allChats : t.sidebar.allNotes}
        onBack={() => router.back()}
        search={{
          label: searchLabel,
          open: searchOpen,
          testID: `${kind}-search-button`,
          onPress: onSearchPress,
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
            onChangeText={onQueryChange}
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
}

function InboxListEmpty({
  inbox,
  isSearching,
  kind,
  query,
}: {
  inbox: InboxQuery;
  isSearching: boolean;
  kind: InboxTabKind;
  query: string;
}) {
  if (inbox.isInitialLoading) {
    return <StreamSkeleton />;
  }
  if (inbox.error && inbox.items.length === 0) {
    return (
      <StreamLoadError
        onRetry={() => {
          void inbox.refetch();
        }}
      />
    );
  }
  if (isSearching) {
    return <StreamSearchEmpty query={query.trim()} />;
  }
  return <StreamEmptyState kind={kind} />;
}

function InboxListFooter({
  foreground,
  inbox,
  isSearching,
  kind,
  mutedForeground,
  onOpenArchived,
  styles,
}: {
  foreground: string;
  inbox: InboxQuery;
  isSearching: boolean;
  kind: InboxTabKind;
  mutedForeground: string;
  onOpenArchived: () => void;
  styles: ReturnType<typeof useInboxTabStyles>;
}) {
  const showArchived = kind === 'chat' && !isSearching;
  return (
    <>
      {inbox.isFetchingNextPage ? (
        <ActivityIndicator style={styles.spinner} testID={`${kind}-loading-more`} />
      ) : null}
      {showArchived ? (
        <Pressable
          accessibilityRole="button"
          onPress={onOpenArchived}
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
  );
}

export function InboxTabScreen({ kind }: InboxTabScreenProps) {
  const router = useRouter();
  const { search: openSearch } = useLocalSearchParams<{ search?: string }>();
  const { mutedForeground, foreground } = useAppTheme().colors;
  const inbox = useInboxStreamItems();
  const styles = useInboxTabStyles();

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
      shouldFetchNextPage({
        hasNextPage,
        isFetchingNextPage,
        isInitialLoading,
        isSearching,
        itemCount: items.length,
      })
    ) {
      void fetchNextPage();
    }
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, isInitialLoading, isSearching, items.length]);

  const [entry, setEntry] = useState<InboxEntry | null>(null);
  if (
    !inbox.isInitialLoading &&
    (entry === null || entry.source !== inbox.items || entry.filtered !== items)
  ) {
    setEntry(computeEntry(entry, inbox.items, items));
  }
  const enteringIds = useMemo<ReadonlySet<string>>(
    () => entry?.entering ?? new Set<string>(),
    [entry],
  );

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

  const onSearchPress = () => {
    if (searchOpen) {
      setQuery('');
      setSearchOpen(false);
      return;
    }
    setSearchOpen(true);
  };

  const onEndReached = () => {
    if (inbox.hasNextPage && !inbox.isFetchingNextPage) {
      void inbox.fetchNextPage();
    }
  };

  return (
    <View style={styles.container} testID={`${kind}-tab-screen`}>
      <InboxHeader
        kind={kind}
        onQueryChange={setQuery}
        onSearchPress={onSearchPress}
        query={query}
        searchLabel={searchLabel}
        searchOpen={searchOpen}
        styles={styles}
      />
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
        ListEmptyComponent=<InboxListEmpty
          inbox={inbox}
          isSearching={isSearching}
          kind={kind}
          query={query}
        />
        onEndReached={onEndReached}
        onEndReachedThreshold={0.4}
        ListFooterComponent=<InboxListFooter
          foreground={foreground}
          inbox={inbox}
          isSearching={isSearching}
          kind={kind}
          mutedForeground={mutedForeground}
          onOpenArchived={() => router.push(ARCHIVED_CHATS_ROUTE)}
          styles={styles}
        />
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
