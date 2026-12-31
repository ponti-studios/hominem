import { List } from '@ponti-studios/ui/data-display';
import { ListSkeleton, PanelState } from '@ponti-studios/ui/feedback';
import { PageHeader, SectionCard } from '@ponti-studios/ui/layout';
import { MapPin, Star } from 'lucide-react';
import { Link } from 'react-router';

import { RowLink } from '~/components/design/lists';
import { Button } from '~/components/ui/button';

import { usePlaceLists, useSavedPlaces } from '../hooks/use-places';
import { formatRating } from '../lib/format';
import { PlaceSearch } from './place-search';

export function ExplorePage() {
  const places = useSavedPlaces();
  const lists = usePlaceLists();
  const savedPlaces = places.data ?? [];
  const savedLists = lists.data ?? [];

  return (
    <div>
      <PageHeader
        title="Places"
        description="The places you actually like, and the lists you share."
      />

      <div className="flex flex-col gap-5">
        <SectionCard index={0}>
          <div className="p-5 sm:p-6">
            <PlaceSearch />
          </div>
        </SectionCard>

        <SectionCard index={1}>
          <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
            <h2 className="font-mono text-[11px] tracking-[0.16em] text-muted-foreground uppercase">
              Saved places
            </h2>
            <span className="text-sm text-muted-foreground tabular-nums">{savedPlaces.length}</span>
          </div>
          {places.isPending ? <ListSkeleton rows={4} label="Loading saved places" /> : null}
          {places.isError ? (
            <PanelState
              title="Places unavailable"
              action={
                <Button
                  onClick={() => {
                    void places.refetch();
                  }}
                  variant="secondary"
                >
                  Try again
                </Button>
              }
            />
          ) : null}
          {!places.isPending && !places.isError && savedPlaces.length === 0 ? (
            <PanelState
              icon={<MapPin />}
              title="No places yet"
              description="Search above or add one manually to start building your map."
            />
          ) : null}
          {savedPlaces.length > 0 ? (
            <List.Items ariaLabel="Saved places">
              {savedPlaces.map((place) => (
                <li key={place.id}>
                  <RowLink
                    to={`/places/${place.id}`}
                    title={place.name}
                    subtitle={place.address ?? undefined}
                    meta={
                      formatRating(place.rating) ? (
                        <span className="inline-flex items-center gap-1">
                          <Star aria-hidden className="size-3.5" />
                          {formatRating(place.rating)}
                        </span>
                      ) : undefined
                    }
                    chevron
                  />
                </li>
              ))}
            </List.Items>
          ) : null}
        </SectionCard>

        <SectionCard index={2}>
          <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
            <h2 className="font-mono text-[11px] tracking-[0.16em] text-muted-foreground uppercase">
              Lists
            </h2>
            <Link
              className="text-sm text-muted-foreground underline-offset-4 hover:underline"
              to="/places/lists"
            >
              All lists
            </Link>
          </div>
          {lists.isPending ? <ListSkeleton rows={2} label="Loading lists" /> : null}
          {!lists.isPending && !lists.isError && savedLists.length === 0 ? (
            <PanelState
              title="No lists yet"
              description="Group places into lists for trips, neighbourhoods or friends."
              action={
                <Button asChild variant="secondary">
                  <Link to="/places/lists">Create a list</Link>
                </Button>
              }
            />
          ) : null}
          {savedLists.length > 0 ? (
            <List.Items ariaLabel="Lists">
              {savedLists.slice(0, 5).map((list) => (
                <li key={list.id}>
                  <RowLink
                    to={`/places/lists/${list.id}`}
                    title={list.name}
                    subtitle={list.description ?? undefined}
                    meta={
                      <span className="tabular-nums">
                        {list.places.length} place{list.places.length === 1 ? '' : 's'}
                      </span>
                    }
                    chevron
                  />
                </li>
              ))}
            </List.Items>
          ) : null}
        </SectionCard>
      </div>
    </div>
  );
}
