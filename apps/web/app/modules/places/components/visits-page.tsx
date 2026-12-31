import { ListSkeleton, PanelState } from '@ponti-studios/ui/feedback';
import { SelectField, TextInput } from '@ponti-studios/ui/forms';
import { PageHeader, SectionCard } from '@ponti-studios/ui/layout';
import { Chip } from '@ponti-studios/ui/primitives';
import { Star } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';

import { useMyVisits } from '../hooks/use-places';
import { formatPlaceDate } from '../lib/format';

export function VisitsPage() {
  const visits = useMyVisits();
  const [query, setQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (visits.data ?? []).filter((visit) => {
      if (!q) return true;
      return [visit.title ?? '', visit.place?.name ?? '', ...(visit.tags ?? [])]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
    return [...list].sort((a, b) => {
      const diff = new Date(a.date).getTime() - new Date(b.date).getTime();
      return sortOrder === 'newest' ? -diff : diff;
    });
  }, [visits.data, query, sortOrder]);

  return (
    <div>
      <PageHeader
        title="Visits"
        description="Every place you've logged, newest first."
        badges={
          <>
            <Chip>{visits.data?.length ?? 0} visits</Chip>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_200px]">
        <TextInput
          label="Filter"
          name="query"
          placeholder="Search places, notes or tags"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <SelectField
          label="Sort"
          name="sort"
          value={sortOrder}
          onChange={(value) => setSortOrder(value === 'oldest' ? 'oldest' : 'newest')}
          options={[
            { value: 'newest', label: 'Newest first' },
            { value: 'oldest', label: 'Oldest first' },
          ]}
        />
      </div>
      <SectionCard index={0}>
        {visits.isPending ? <ListSkeleton rows={4} label="Loading visits" /> : null}
        {!visits.isPending && filtered.length === 0 ? (
          <PanelState
            title={
              visits.data?.length === 0 ? 'No visits logged yet' : 'No visits match that filter'
            }
            description="Open a place and log a visit to start your history."
          />
        ) : null}
        {filtered.length > 0 ? (
          <ul aria-label="Visits" className="divide-y divide-border">
            {filtered.map((visit) => (
              <li className="p-4" key={visit.id}>
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        {formatPlaceDate(visit.date)}
                      </span>
                      <span className="font-medium text-foreground">{visit.title ?? 'Visit'}</span>
                      {visit.visitRating != null ? (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <Star aria-hidden className="size-3.5" />
                          {visit.visitRating}
                        </span>
                      ) : null}
                    </div>
                    {visit.place ? (
                      <Link
                        className="mt-0.5 block text-sm text-muted-foreground hover:underline"
                        to={`/places/${visit.place.id}`}
                      >
                        {visit.place.name}
                      </Link>
                    ) : null}
                    {visit.description ? (
                      <p className="mt-1 text-sm text-muted-foreground">{visit.description}</p>
                    ) : null}
                    {visit.visitNotes ? (
                      <p className="mt-1 text-sm text-foreground">
                        <span className="font-medium">Notes:</span> {visit.visitNotes}
                      </p>
                    ) : null}
                    {visit.visitReview ? (
                      <p className="mt-1 text-sm text-foreground">
                        <span className="font-medium">Review:</span> {visit.visitReview}
                      </p>
                    ) : null}
                    {(visit.tags ?? []).length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {(visit.tags ?? []).map((tag) => (
                          <Chip key={tag}>{tag}</Chip>
                        ))}
                      </div>
                    ) : null}
                    {(visit.people ?? []).length > 0 ? (
                      <p className="mt-1 text-sm text-muted-foreground">
                        With {visit.people.join(', ')}
                      </p>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </SectionCard>
    </div>
  );
}
