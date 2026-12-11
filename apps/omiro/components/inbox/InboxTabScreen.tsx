import { FlashList, type ListRenderItem } from '@shopify/flash-list';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Keyboard, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Composer } from '~/components/composer/Composer';
import { ComposerDock, useComposerDockMetrics } from '~/components/composer/ComposerDock';
import { RootHeader } from '~/components/navigation/root-header';
import { useStyles } from '~/components/theme';
import { PlannerSheets } from '~/components/time/PlannerSheets';
import { usePlanner } from '~/components/time/use-planner';
import { TextField } from '~/components/ui/text-field';
import { useInboxStreamItems } from '~/services/inbox/use-inbox-stream-items';
import { clearAllDraft, readAllDraft, writeAllDraft } from '~/services/navigation/launch-state';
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

// A page of the inbox that is mostly the other kind can leave this tab's list
// short of a screenful; keep paging until there is enough to scroll.
const MIN_ROWS_BEFORE_IDLE_PAGING = 12;

interface InboxTabScreenProps {
  kind: InboxTabKind;
}

// The Chat and Notes tabs: the same composer and the same list, filtered to
// one kind. The tab decides what the composer makes: Chat starts chats, Notes
// saves notes.
export function InboxTabScreen({ kind }: InboxTabScreenProps) {
  const { inset: composerInset, restingInset } = useComposerDockMetrics();
  // These screens have no navigation bar, so they keep their rows out from under the status bar.
  const { top: statusBarHeight } = useSafeAreaInsets();
  const inbox = useInboxStreamItems();
  const planner = usePlanner();
  const [composerHeight, setComposerHeight] = useState(0);
  const styles = useStyles((theme) => ({
    container: { flex: 1, backgroundColor: theme.colors.background, paddingTop: statusBarHeight },
    // Without this, an unstyled FlashList nested in a `flex: 1` parent
    // isn't bounded to the space Yoga reserved for it -- it renders past
    // its own box and overlaps the composer dock sibling below it.
    list: { flex: 1 },
    content: { paddingBottom: 16 },
    spinner: { paddingVertical: 12 },
    header: { paddingBottom: 12, paddingHorizontal: theme.spacing['2xl'], paddingTop: 6 },
    // One Thing: search is a plain underlined line, revealed by the header button.
    // The underline lives on the wrapper so TextField's animated border cannot win.
    searchLine: { borderBottomColor: theme.colors.border, borderBottomWidth: 1, marginTop: 10 },
    search: {
      backgroundColor: theme.colors.background,
      borderRadius: 0,
      fontSize: 17,
      minHeight: 44,
      paddingHorizontal: 2,
    },
    // The composer floats over the list rather than sitting below it.
    dockFloat: { bottom: 0, left: 0, position: 'absolute', right: 0 },
  }));

  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  // The pull spinner is only for an actual pull. iOS draws it frozen when it is
  // switched on from code, so background reloads get their own spinner.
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
      // A search looks through everything, not just the pages loaded so far.
      (isSearching || items.length < MIN_ROWS_BEFORE_IDLE_PAGING)
    ) {
      void fetchNextPage();
    }
  }, [fetchNextPage, hasNextPage, isFetchingNextPage, isInitialLoading, isSearching, items.length]);

  // Seeded with whatever the first settled render holds (including empty),
  // then grows with every commit -- the same gating ChatMessageList uses so
  // historical rows never count as new.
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
    ({ item }) => <InboxStreamItem isNew={enteringIds.has(item.id)} item={item} />,
    [enteringIds],
  );

  const header = (
    <View style={styles.header}>
      <RootHeader
        label={t.pages[kind].title}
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

  const composer = (
    <Composer
      entryMode={kind}
      initialMessage={readAllDraft()}
      isPlanning={planner.isPlanning}
      mode="inbox"
      onPlan={planner.plan}
      onClearDraft={clearAllDraft}
      onDraftChange={writeAllDraft}
      onSent={Keyboard.dismiss}
    />
  );

  return (
    <View style={styles.container} testID={`${kind}-tab-screen`}>
      {/* Fixed above the list, not in its header: pull-to-refresh must spin
          below the title bar, and the bar must not scroll away. */}
      {header}
      {inbox.isRefreshing && !isPulling ? (
        <ActivityIndicator style={styles.spinner} testID={`${kind}-refreshing`} />
      ) : null}
      <FlashList
        style={styles.list}
        // The list runs under the floating composer. Real reserved space (not
        // `contentInset`, which only affects overscroll) keeps the last row
        // clear of the composer at rest and while the keyboard lifts it.
        contentContainerStyle={[
          styles.content,
          { paddingBottom: composerHeight + restingInset + composerInset + 16 },
        ]}
        contentInsetAdjustmentBehavior="never"
        data={items}
        keyExtractor={(item) => item.id}
        // New rows land at the top of this list (an optimistic note, a fresh
        // chat). Keeping the visible row pinned would scroll the list away from
        // them, so let the content grow from the top instead.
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
          inbox.isFetchingNextPage ? (
            <ActivityIndicator style={styles.spinner} testID={`${kind}-loading-more`} />
          ) : null
        }
        refreshControl=<RefreshControl
          refreshing={isPulling}
          onRefresh={() => {
            setIsPulling(true);
            void inbox.refetch().finally(() => setIsPulling(false));
          }}
        />
        renderItem={renderItem}
        scrollIndicatorInsets={{ bottom: restingInset + composerInset }}
        showsVerticalScrollIndicator={false}
      />
      <View pointerEvents="box-none" style={styles.dockFloat}>
        <ComposerDock restingInset={restingInset} testID={`${kind}-composer-dock`}>
          <View
            pointerEvents="box-none"
            onLayout={(event) => setComposerHeight(event.nativeEvent.layout.height)}
          >
            {composer}
          </View>
        </ComposerDock>
      </View>
      <PlannerSheets planner={planner} />
    </View>
  );
}
