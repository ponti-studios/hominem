import type { CollectionSummary } from '@hominem/rpc/types';
import { useMemo } from 'react';
import { Alert } from 'react-native';

import { GroupedList } from '~/components/ui/grouped-list';
import { Column } from '~/components/ui/layout';
import { GroupRow, RowGroup, ScreenStatus } from '~/components/ui/screen-kit';
import {
  useCollectionPages,
  useCollectionsHolding,
  useSetCollectionItem,
} from '~/services/collections/use-collections';

import { CheckRow } from './CheckRow';
import { countLabel } from './collection-model';
import { useNewCollection } from './use-new-collection';

const keyOf = (collection: CollectionSummary) => collection.id;

// The list does not say what role you have, so a collection you may only look at refuses here.
const isRefused = (error: Error) => 'status' in error && error.status === 404;

const showFailure = (error: Error) =>
  Alert.alert(isRefused(error) ? 'You can only view this collection' : 'Couldn’t save. Try again');

function CollectionCheckRow({
  collection,
  included,
  noteId,
}: {
  collection: CollectionSummary;
  included: boolean;
  noteId: string;
}) {
  const setItem = useSetCollectionItem();
  return (
    <CheckRow
      busy={setItem.isPending}
      checked={setItem.isPending ? setItem.variables.included : included}
      onToggle={() =>
        setItem.mutate(
          {
            collectionId: collection.id,
            entityId: noteId,
            entityType: 'notes',
            included: !included,
          },
          { onError: showFailure },
        )
      }
      subtitle={countLabel(collection.itemCount)}
      testID={`add-to-${collection.id}`}
      title={collection.name}
    />
  );
}

/** Which collections a note is in. */
export function AddToCollectionScreen({ noteId }: { noteId: string }) {
  const pages = useCollectionPages();
  const holding = useCollectionsHolding('notes', noteId);
  const setItem = useSetCollectionItem();
  const create = useNewCollection((collection) =>
    setItem.mutate(
      { collectionId: collection.id, entityId: noteId, entityType: 'notes', included: true },
      { onError: showFailure },
    ),
  );
  const ready = pages.data !== undefined && holding.data !== undefined;
  const sections = useMemo(
    () => [{ data: ready ? (pages.data ?? []) : [], key: 'collections' }],
    [pages.data, ready],
  );
  const refresh = () => Promise.all([pages.refetch(), holding.refetch()]);
  return (
    <GroupedList
      empty={
        ready ? undefined : (
          <ScreenStatus
            error={pages.isError || holding.isError}
            onRetry={refresh}
            title="Collections unavailable"
          />
        )
      }
      header={
        <Column paddingBottom={14}>
          <RowGroup>
            <GroupRow
              leading="plus"
              onPress={() => create()}
              testID="add-to-new-collection"
              title="New collection"
            />
          </RowGroup>
        </Column>
      }
      keyOf={keyOf}
      loadingMore={pages.isFetchingNextPage}
      onEndReached={() => {
        if (pages.hasNextPage && !pages.isFetchingNextPage) {
          void pages.fetchNextPage();
        }
      }}
      onRefresh={refresh}
      renderRow={(collection) => (
        <CollectionCheckRow
          collection={collection}
          included={holding.data?.has(collection.id) ?? false}
          noteId={noteId}
        />
      )}
      sections={sections}
      testID="add-to-collection-screen"
    />
  );
}
