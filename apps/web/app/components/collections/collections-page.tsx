import { List } from '@ponti-studios/ui/data-display';
import { ListSkeleton, PanelState } from '@ponti-studios/ui/feedback';
import { PageHeader, SectionCard } from '@ponti-studios/ui/layout';
import { AddButton } from '@ponti-studios/ui/primitives';
import { ChevronLeft, ChevronRight, Users } from 'lucide-react';
import { useState } from 'react';

import { CollaborationNotifications } from '~/components/collaboration-notifications';
import { RowLink } from '~/components/design/lists';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { useCollectionsList } from '~/hooks/use-collections';

import { CreateCollectionDialog } from './create-collection-dialog';

const PAGE_SIZE = 20;

const dateFormatter = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export function CollectionsPage({ view }: { view: 'all' | 'shared' }) {
  const [page, setPage] = useState(0);
  const { data, error, isPending, refetch } = useCollectionsList();
  const shared = view === 'shared';
  const collections = (data?.collections ?? []).filter(
    (collection) => !shared || collection.shared,
  );
  const pageCollections = collections.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const pageCount = Math.max(1, Math.ceil(collections.length / PAGE_SIZE));

  function handleRetry() {
    // eslint-disable-next-line no-void -- fire-and-forget refetch, result intentionally unused
    void refetch();
  }

  return (
    <div>
      <PageHeader
        title={shared ? 'Shared' : 'Collections'}
        actions={<CreateCollectionDialog trigger={<AddButton label="New collection" />} />}
      />

      <div className="flex flex-col gap-4">
        {shared ? null : <CollaborationNotifications />}

        <SectionCard index={1}>
          {isPending ? <ListSkeleton rows={5} label="Loading collections" /> : null}
          {error ? (
            <PanelState
              title="Collections unavailable"
              action={
                <Button onClick={handleRetry} variant="secondary">
                  Try again
                </Button>
              }
            />
          ) : null}
          {!isPending && !error && collections.length === 0 ? (
            <PanelState
              title={shared ? 'Nothing shared yet' : 'No collections yet'}
              description={
                shared
                  ? 'Collections you share, or that others share with you, show up here.'
                  : 'Group notes and sets together to find them faster.'
              }
              action={<CreateCollectionDialog />}
            />
          ) : null}
          {!isPending && !error && pageCollections.length > 0 ? (
            <List.Items ariaLabel="Collections">
              {pageCollections.map((collection) => (
                <li key={collection.id}>
                  <RowLink
                    to={`/collections/${collection.id}`}
                    title={collection.name}
                    subtitle={collection.description ?? undefined}
                    badges={
                      collection.shared ? (
                        <Badge className="gap-1" variant="secondary">
                          <Users className="size-3" /> Shared
                        </Badge>
                      ) : null
                    }
                    meta={
                      <>
                        <span>
                          {collection.itemCount} item{collection.itemCount === 1 ? '' : 's'}
                        </span>
                        <span className="hidden sm:inline">
                          {dateFormatter.format(new Date(collection.updatedAt))}
                        </span>
                      </>
                    }
                  />
                </li>
              ))}
            </List.Items>
          ) : null}
        </SectionCard>
      </div>

      {collections.length > PAGE_SIZE ? (
        <nav aria-label="Collection pages" className="mt-5 flex items-center justify-between">
          <Button
            disabled={page === 0}
            onClick={() => setPage((current) => current - 1)}
            variant="outline"
          >
            <ChevronLeft /> Previous
          </Button>
          <span className="text-sm text-muted-foreground tabular-nums">
            Page <span className="numeric">{page + 1}</span> of{' '}
            <span className="numeric">{pageCount}</span>
          </span>
          <Button
            disabled={page >= pageCount - 1}
            onClick={() => setPage((current) => current + 1)}
            variant="outline"
          >
            Next <ChevronRight />
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
