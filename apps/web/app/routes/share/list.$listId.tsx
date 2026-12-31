import { PanelState } from '@ponti-studios/ui/feedback';
import { PageHeader, SectionCard } from '@ponti-studios/ui/layout';
import { Link } from 'react-router';

import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import { userContext } from '~/lib/middleware';
import { createPlacesPublicServerClient } from '~/modules/places/lib/server-client';

import type { Route } from './+types/list.$listId';

export async function loader({ params, context }: Route.LoaderArgs) {
  const response = await createPlacesPublicServerClient().lists.public[':id'].$get({
    param: { id: params.listId },
  });
  if (response.status === 404) throw new Response('List not found', { status: 404 });
  if (!response.ok) throw new Response('Failed to load list', { status: 500 });
  const list = await response.json();
  return { list, isAuthenticated: Boolean(context.get(userContext)) };
}

export const meta: Route.MetaFunction = () => [{ title: 'Shared Places list' }];

export default function ShareListPage({ loaderData }: Route.ComponentProps) {
  const { list, isAuthenticated } = loaderData;
  return (
    <div>
      <PageHeader
        title={list.name}
        description={list.description ?? undefined}
        badges={
          <>
            <Badge variant="secondary">Public list</Badge>
            <Badge variant="outline">
              {list.places.length} place{list.places.length === 1 ? '' : 's'}
            </Badge>
          </>
        }
      />
      <SectionCard index={0}>
        {list.places.length === 0 ? (
          <PanelState title="No places yet" description="This list is still being put together." />
        ) : (
          <ul aria-label="Shared list places" className="divide-y divide-border">
            {list.places.map((place) => (
              <li className="flex items-start gap-3 p-4" key={place.id}>
                {place.imageUrl ? (
                  <img
                    alt=""
                    className="size-14 shrink-0 rounded-lg object-cover"
                    src={place.imageUrl}
                  />
                ) : null}
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-foreground">{place.name}</p>
                  {place.address ? (
                    <p className="mt-0.5 text-sm text-muted-foreground">{place.address}</p>
                  ) : null}
                  {place.description ? (
                    <p className="mt-1 text-sm text-foreground">{place.description}</p>
                  ) : null}
                </div>
                {place.rating != null ? (
                  <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                    {place.rating.toFixed(1)} ★
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
      <div className="mt-6 flex items-center justify-between gap-4">
        {list.createdBy?.name?.trim() ? (
          <p className="text-sm text-muted-foreground">Curated by {list.createdBy.name}</p>
        ) : (
          <span />
        )}
        <Button asChild size="sm" variant="outline">
          {isAuthenticated ? (
            <Link to={`/places/lists/${list.id}`}>Open in Places</Link>
          ) : (
            <a href={`/auth?next=${encodeURIComponent('/places')}`}>Plan your own places</a>
          )}
        </Button>
      </div>
    </div>
  );
}
