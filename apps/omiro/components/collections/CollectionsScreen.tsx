import type { CollectionSummary } from '@hominem/rpc/types';
import { Stack, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';

import { useAppTheme } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { EmptyState } from '~/components/ui/EmptyState';
import { GroupedList } from '~/components/ui/grouped-list';
import AppIcon from '~/components/ui/icon';
import { Column, Row } from '~/components/ui/layout';
import { GroupRow, HeaderAction, ScreenStatus, Segmented } from '~/components/ui/screen-kit';
import { useFilledList } from '~/hooks/use-filled-list';
import { useReceivedCollectionInvites } from '~/services/collections/use-collection-sharing';
import { useCollectionPages } from '~/services/collections/use-collections';
import { getCollectionRoute } from '~/services/navigation/routes';

import { countLabel } from './collection-model';
import { CollectionInvites } from './CollectionInvites';
import { useNewCollection } from './use-new-collection';

type CollectionsView = 'all' | 'shared';

const VIEWS: { key: CollectionsView; label: string; testID: string }[] = [
  { key: 'all', label: 'All', testID: 'collections-all' },
  { key: 'shared', label: 'Shared', testID: 'collections-shared' },
];

const keyOf = (collection: CollectionSummary) => collection.id;

function CollectionRow({
  collection,
  onPress,
}: {
  collection: CollectionSummary;
  onPress: () => void;
}) {
  const { mutedForeground } = useAppTheme().colors;
  const { description, id, itemCount, name, shared } = collection;
  return (
    <GroupRow
      accessibilityLabel={[name, description, countLabel(itemCount), shared ? 'Shared' : null]
        .filter(Boolean)
        .join(', ')}
      onPress={onPress}
      subtitle={description ?? undefined}
      testID={`collection-${id}`}
      title={name}
      trailing={
        <Row align="center" gap={8}>
          {shared ? <AppIcon name="person.2" size={15} tintColor={mutedForeground} /> : null}
          <AppText tone="mutedForeground" variant="numeric">
            {itemCount}
          </AppText>
        </Row>
      }
      trailingIcon="chevron"
    />
  );
}

export function CollectionsScreen() {
  const router = useRouter();
  const pages = useCollectionPages();
  const invites = useReceivedCollectionInvites();
  const [view, setView] = useState<CollectionsView>('all');
  const open = (id: string) => router.push(getCollectionRoute(id));
  const create = useNewCollection((collection) => open(collection.id));
  const { data } = pages;
  const shown = useMemo(
    () => (data ?? []).filter((collection) => view === 'all' || collection.shared),
    [data, view],
  );
  const sections = useMemo(() => [{ data: shown, key: 'collections' }], [shown]);
  const showMore = useFilledList({
    count: shown.length,
    failed: pages.isFetchNextPageError,
    fetchNextPage: pages.fetchNextPage,
    hasNextPage: pages.hasNextPage,
    isFetchingNextPage: pages.isFetchingNextPage,
  });
  const refresh = () => Promise.all([pages.refetch(), invites.refetch()]);
  const waiting = pages.isPending || (shown.length === 0 && pages.isFetchingNextPage);

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderAction
              label="New collection"
              onPress={() => create()}
              testID="collections-new"
            />
          ),
        }}
      />
      <GroupedList
        empty={
          waiting || (pages.isError && !data) ? (
            <ScreenStatus error={!waiting} onRetry={refresh} title="Collections unavailable" />
          ) : (
            <EmptyState
              action={
                view === 'all' ? { label: 'New collection', onPress: () => create() } : undefined
              }
              icon="square.stack"
              title={view === 'all' ? 'No collections yet' : 'Nothing shared yet'}
            />
          )
        }
        header={
          <Column gap={14} paddingBottom={14}>
            <CollectionInvites onJoined={open} />
            <Segmented onChange={setView} options={VIEWS} value={view} />
          </Column>
        }
        keyOf={keyOf}
        loadingMore={pages.isFetchingNextPage && shown.length > 0}
        onEndReached={showMore}
        onRefresh={refresh}
        renderRow={(collection) => (
          <CollectionRow collection={collection} onPress={() => open(collection.id)} />
        )}
        sections={sections}
        testID="collections-screen"
      />
    </>
  );
}
