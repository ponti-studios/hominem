import { useMemo, useState } from 'react';
import { Alert } from 'react-native';

import { EmptyState } from '~/components/ui/EmptyState';
import { GroupedList } from '~/components/ui/grouped-list';
import { Column } from '~/components/ui/layout';
import { InputRow, RowGroup, ScreenStatus, Segmented } from '~/components/ui/screen-kit';
import { useFilledList } from '~/hooks/use-filled-list';
import {
  useCollection,
  useNoteSearch,
  useSetCollectionItem,
} from '~/services/collections/use-collections';
import { useInboxStreamItems } from '~/services/inbox/use-inbox-stream-items';
import { usePlaces } from '~/services/places/use-places';

import { CheckRow } from './CheckRow';

type Source = 'notes' | 'places';

interface Candidate {
  id: string;
  subtitle?: string;
  title: string;
}

const SOURCES: { key: Source; label: string; testID: string }[] = [
  { key: 'notes', label: 'Notes', testID: 'collection-add-notes' },
  { key: 'places', label: 'Places', testID: 'collection-add-places' },
];

const keyOf = (candidate: Candidate) => candidate.id;

/** Notes as a list to pick from: the newest first, or what matches the words typed. */
function useNoteCandidates(query: string, enabled: boolean) {
  const inbox = useInboxStreamItems({ enabled });
  const search = useNoteSearch(enabled ? query : '');
  const recent = useMemo(
    () =>
      inbox.items
        .filter((item) => item.kind === 'note')
        .map((item): Candidate => ({ id: item.entityId, title: item.title ?? 'Untitled' })),
    [inbox.items],
  );
  const found = useMemo(
    () =>
      (search.data ?? []).map((note): Candidate => ({
        id: note.id,
        title: note.title ?? note.excerpt ?? 'Untitled',
      })),
    [search.data],
  );
  const showMore = useFilledList({
    count: recent.length,
    enabled: enabled && query === '',
    failed: inbox.error !== null,
    fetchNextPage: inbox.fetchNextPage,
    hasNextPage: inbox.hasNextPage,
    isFetchingNextPage: inbox.isFetchingNextPage,
  });
  return query === ''
    ? {
        failed: inbox.error !== null,
        loading: inbox.isInitialLoading || inbox.isFetchingNextPage,
        loadingMore: inbox.isFetchingNextPage,
        refetch: inbox.refetch,
        rows: recent,
        showMore,
      }
    : {
        failed: search.isError,
        loading: search.isPending || search.isFetching,
        loadingMore: search.isFetchingNextPage,
        refetch: search.refetch,
        rows: found,
        showMore: () => {
          if (search.hasNextPage && !search.isFetchingNextPage) {
            void search.fetchNextPage();
          }
        },
      };
}

function usePlaceCandidates(query: string) {
  const places = usePlaces();
  const rows = useMemo(
    () =>
      (places.data ?? [])
        .filter((place) =>
          `${place.name} ${place.address ?? ''}`.toLowerCase().includes(query.toLowerCase()),
        )
        .map((place): Candidate => ({
          id: place.id,
          subtitle: place.address ?? undefined,
          title: place.name,
        })),
    [places.data, query],
  );
  return {
    failed: places.isError,
    loading: places.isPending,
    loadingMore: false,
    refetch: places.refetch,
    rows,
    showMore: undefined,
  };
}

function CandidateRow({
  candidate,
  collectionId,
  included,
  source,
}: {
  candidate: Candidate;
  collectionId: string;
  included: boolean;
  source: Source;
}) {
  const setItem = useSetCollectionItem();
  return (
    <CheckRow
      busy={setItem.isPending}
      checked={setItem.isPending ? setItem.variables.included : included}
      onToggle={() =>
        setItem.mutate(
          { collectionId, entityId: candidate.id, entityType: source, included: !included },
          {
            onError: () => Alert.alert(included ? 'Couldn’t remove it' : 'Couldn’t add it'),
          },
        )
      }
      subtitle={candidate.subtitle}
      testID={`collection-candidate-${candidate.id}`}
      title={candidate.title}
    />
  );
}

/** Everything of yours that can go in a collection, checked when it is in. */
export function AddItemsScreen({ id }: { id: string }) {
  const [source, setSource] = useState<Source>('notes');
  const [text, setText] = useState('');
  const query = text.trim();
  const collection = useCollection(id);
  const notes = useNoteCandidates(query, source === 'notes');
  const places = usePlaceCandidates(query);
  const list = source === 'notes' ? notes : places;
  const { rows } = list;
  const sections = useMemo(() => [{ data: rows, key: 'candidates' }], [rows]);
  const included = useMemo(
    () =>
      new Set(
        (collection.data?.items ?? [])
          .filter((item) => item.entityType === source)
          .map((item) => item.entityId),
      ),
    [collection.data, source],
  );
  const refresh = () => Promise.all([collection.refetch(), list.refetch()]);

  if (!collection.data) {
    return (
      <ScreenStatus error={collection.isError} onRetry={refresh} title="Collection unavailable" />
    );
  }

  return (
    <GroupedList
      empty={
        list.loading || list.failed ? (
          <ScreenStatus
            error={list.failed && !list.loading}
            onRetry={refresh}
            title={source === 'notes' ? 'Notes unavailable' : 'Places unavailable'}
          />
        ) : (
          <EmptyState title={query ? 'No matches' : `No ${source} yet`} />
        )
      }
      header={
        <Column gap={14} paddingBottom={14}>
          <RowGroup>
            <InputRow
              autoCorrect={false}
              clearButtonMode="while-editing"
              onChangeText={setText}
              placeholder="Search"
              returnKeyType="search"
              testID="collection-add-search"
              value={text}
            />
          </RowGroup>
          <Segmented onChange={setSource} options={SOURCES} value={source} />
        </Column>
      }
      keyOf={keyOf}
      loadingMore={list.loadingMore && rows.length > 0}
      onEndReached={list.showMore}
      onRefresh={refresh}
      renderRow={(candidate) => (
        <CandidateRow
          candidate={candidate}
          collectionId={id}
          included={included.has(candidate.id)}
          source={source}
        />
      )}
      sections={sections}
      testID="collection-add-screen"
    />
  );
}
