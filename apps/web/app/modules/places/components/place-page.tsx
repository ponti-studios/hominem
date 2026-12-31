import type { PlaceVisit } from '@hominem/rpc/types';
import { DetailField, DetailSection, Stat } from '@ponti-studios/ui/data-display';
import { ListSkeleton, PanelState } from '@ponti-studios/ui/feedback';
import { TextAreaInput, TextInput } from '@ponti-studios/ui/forms';
import { PageHeader, SectionCard } from '@ponti-studios/ui/layout';
import { Chip } from '@ponti-studios/ui/primitives';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { DeleteButton } from '~/components/design/delete-button';
import { Button } from '~/components/ui/button';

import {
  useAddPlaceToLists,
  useDeleteSavedPlace,
  useDeleteVisit,
  useListsContainingPlace,
  useLogVisit,
  usePlaceVisits,
  useRemovePlaceFromList,
  usePlaceLists,
  useSavedPlace,
  useUpdateVisit,
  useVisitStats,
} from '../hooks/use-places';
import { formatRating, formatPlaceDate, splitTags, todayInputValue } from '../lib/format';

function googleMapsUrl(place: { name: string; address: string | null; googleMapsId: string }) {
  if (place.googleMapsId && !place.googleMapsId.startsWith('manual-')) {
    return `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(place.googleMapsId)}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${place.name} ${place.address ?? ''}`.trim(),
  )}`;
}

type VisitDraft = {
  title: string;
  date: string;
  description: string;
  visitNotes: string;
  visitReview: string;
  visitRating: number | null;
  tags: string;
  people: string;
};

function emptyDraft(): VisitDraft {
  return {
    title: '',
    date: todayInputValue(),
    description: '',
    visitNotes: '',
    visitReview: '',
    visitRating: null,
    tags: '',
    people: '',
  };
}

function draftFromVisit(visit: PlaceVisit): VisitDraft {
  return {
    title: visit.title ?? '',
    date: visit.date.slice(0, 10),
    description: visit.description ?? '',
    visitNotes: visit.visitNotes ?? '',
    visitReview: visit.visitReview ?? '',
    visitRating: visit.visitRating,
    tags: (visit.tags ?? []).join(', '),
    people: (visit.people ?? []).join(', '),
  };
}

function VisitForm({
  placeId,
  visit,
  onDone,
}: {
  placeId: string;
  visit?: PlaceVisit;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState<VisitDraft>(() =>
    visit ? draftFromVisit(visit) : emptyDraft(),
  );
  const logVisit = useLogVisit(placeId);
  const updateVisit = useUpdateVisit();
  const pending = logVisit.isPending || updateVisit.isPending;

  function update(patch: Partial<VisitDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.title.trim()) return;
    const payload = {
      title: draft.title.trim(),
      description: draft.description.trim() || null,
      date: draft.date,
      visitNotes: draft.visitNotes.trim() || null,
      visitRating: draft.visitRating,
      visitReview: draft.visitReview.trim() || null,
      tags: splitTags(draft.tags),
      people: splitTags(draft.people),
    };
    if (visit) {
      updateVisit.mutate({ visitId: visit.id, input: payload }, { onSuccess: onDone });
    } else {
      logVisit.mutate(payload, { onSuccess: onDone });
    }
  }

  return (
    <form className="flex flex-col gap-3 p-4" onSubmit={handleSubmit}>
      <TextInput
        label="Title"
        name="title"
        required
        placeholder="Dinner at…"
        value={draft.title}
        onChange={(event) => update({ title: event.target.value })}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextInput
          label="Date"
          name="date"
          type="date"
          required
          value={draft.date}
          onChange={(event) => update({ date: event.target.value })}
        />
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-foreground">Rating</span>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((rating) => (
              <Button
                aria-pressed={draft.visitRating === rating}
                key={rating}
                onClick={() =>
                  update({ visitRating: draft.visitRating === rating ? null : rating })
                }
                size="sm"
                type="button"
                variant={draft.visitRating === rating ? 'default' : 'outline'}
              >
                {rating}
              </Button>
            ))}
          </div>
        </div>
      </div>
      <TextAreaInput
        label="Description"
        name="description"
        rows={2}
        value={draft.description}
        onChange={(event) => update({ description: event.target.value })}
      />
      <TextAreaInput
        label="Notes"
        name="visitNotes"
        rows={2}
        value={draft.visitNotes}
        onChange={(event) => update({ visitNotes: event.target.value })}
      />
      <TextAreaInput
        label="Review"
        name="visitReview"
        rows={2}
        value={draft.visitReview}
        onChange={(event) => update({ visitReview: event.target.value })}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextInput
          label="Tags"
          name="tags"
          hint="Comma separated"
          value={draft.tags}
          onChange={(event) => update({ tags: event.target.value })}
        />
        <TextInput
          label="People"
          name="people"
          hint="Comma separated"
          value={draft.people}
          onChange={(event) => update({ people: event.target.value })}
        />
      </div>
      {logVisit.isError || updateVisit.isError ? (
        <p className="text-sm text-destructive-text">Could not save that visit.</p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button onClick={onDone} type="button" variant="outline">
          Cancel
        </Button>
        <Button disabled={pending || !draft.title.trim()} type="submit">
          {pending ? 'Saving…' : visit ? 'Save visit' : 'Log visit'}
        </Button>
      </div>
    </form>
  );
}

export function PlacePage({ placeId }: { placeId: string }) {
  const navigate = useNavigate();
  const place = useSavedPlace(placeId);
  const lists = usePlaceLists();
  const containing = useListsContainingPlace(placeId);
  const visits = usePlaceVisits(placeId);
  const stats = useVisitStats(placeId);
  const addToLists = useAddPlaceToLists(placeId);
  const removeFromList = useRemovePlaceFromList(placeId);
  const deletePlace = useDeleteSavedPlace(placeId);
  const deleteVisit = useDeleteVisit();
  const [showLogVisit, setShowLogVisit] = useState(false);
  const [editingVisitId, setEditingVisitId] = useState<string | null>(null);

  if (place.isPending) {
    return (
      <div>
        <PageHeader title="Place" />
        <ListSkeleton rows={4} label="Loading place" />
      </div>
    );
  }
  if (place.isError || !place.data) {
    return (
      <div>
        <PageHeader title="Place" />
        <PanelState
          title="Place not found"
          action={
            <Button asChild variant="secondary">
              <Link to="/places">Back to Places</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const data = place.data;
  const photo = data.imageUrl ?? data.photos?.[0] ?? null;
  const containingIds = new Set((containing.data ?? []).map((item) => item.id));
  const visitList = visits.data ?? [];
  const visitStats = stats.data;

  function toggleList(listId: string) {
    if (containingIds.has(listId)) {
      removeFromList.mutate(listId);
    } else {
      addToLists.mutate({ listIds: [listId] });
    }
  }

  return (
    <div>
      <div className="mb-2">
        <Link
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          to="/places"
        >
          <ArrowLeft aria-hidden className="size-4" /> Places
        </Link>
      </div>
      <PageHeader
        title={data.name}
        description={data.address ?? undefined}
        badges={
          <>
            {data.rating != null ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-medium">
                <Star aria-hidden className="size-3.5" /> {formatRating(data.rating)}
              </span>
            ) : null}
            {(data.types ?? []).slice(0, 4).map((type) => (
              <Chip key={type}>{type.replaceAll('_', ' ')}</Chip>
            ))}
          </>
        }
        actions={
          <>
            <Button asChild size="sm" variant="outline">
              <a href={googleMapsUrl(data)} rel="noreferrer" target="_blank">
                Google Maps <ExternalLink aria-hidden className="size-3.5" />
              </a>
            </Button>
            <DeleteButton
              itemName={data.name}
              onConfirm={async () => {
                await deletePlace.mutateAsync();
                void navigate('/places');
              }}
            />
          </>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-5">
          {photo ? (
            <img
              alt={data.name}
              className="aspect-[16/9] w-full rounded-3xl border border-border object-cover"
              loading="lazy"
              src={photo}
            />
          ) : null}

          <DetailSection title="Details" index={1}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <DetailField
                label="Address"
                value={
                  data.address ? (
                    <span className="inline-flex items-start gap-1.5">
                      <MapPin aria-hidden className="mt-0.5 size-4 shrink-0" />
                      {data.address}
                    </span>
                  ) : undefined
                }
              />
              <DetailField
                label="Website"
                value={
                  data.websiteUri ? (
                    <a
                      className="inline-flex items-center gap-1.5 underline underline-offset-4"
                      href={data.websiteUri}
                      rel="noreferrer"
                      target="_blank"
                    >
                      {data.websiteUri.replace(/^https?:\/\//, '')}
                      <ExternalLink aria-hidden className="size-3.5" />
                    </a>
                  ) : undefined
                }
              />
              <DetailField
                label="Phone"
                value={
                  data.phoneNumber ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Phone aria-hidden className="size-4" />
                      {data.phoneNumber}
                    </span>
                  ) : undefined
                }
              />
              <DetailField label="Opening hours" value={data.openingHours ?? undefined} />
              <DetailField label="Business status" value={data.businessStatus ?? undefined} />
              <DetailField label="Description" value={data.description ?? undefined} />
            </div>
          </DetailSection>

          <SectionCard index={2}>
            <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
              <h2 className="font-mono text-[11px] tracking-[0.16em] text-muted-foreground uppercase">
                Visit history
              </h2>
              <Button
                onClick={() => {
                  setEditingVisitId(null);
                  setShowLogVisit((current) => !current);
                }}
                size="sm"
                type="button"
                variant="outline"
              >
                <Plus aria-hidden className="size-4" />
                {showLogVisit ? 'Close' : 'Log visit'}
              </Button>
            </div>
            {visitStats ? (
              <div className="grid grid-cols-3 gap-4 border-b border-border px-5 py-4">
                <Stat label="Visits" value={String(visitStats.totalVisits)} />
                <Stat
                  label="Avg rating"
                  value={
                    visitStats.averageRating != null ? visitStats.averageRating.toFixed(1) : '—'
                  }
                />
                <Stat
                  label="Last visit"
                  value={visitStats.lastVisit ? formatPlaceDate(visitStats.lastVisit) : '—'}
                />
              </div>
            ) : null}
            {showLogVisit ? (
              <VisitForm key="new" onDone={() => setShowLogVisit(false)} placeId={placeId} />
            ) : null}
            {visits.isPending ? <ListSkeleton rows={2} label="Loading visits" /> : null}
            {!visits.isPending && visitList.length === 0 ? (
              <PanelState title="No visits recorded yet" description="Log one after you go." />
            ) : null}
            {visitList.length > 0 ? (
              <ul aria-label="Visits" className="divide-y divide-border">
                {visitList.map((visit) => (
                  <li key={visit.id}>
                    {editingVisitId === visit.id ? (
                      <VisitForm
                        onDone={() => setEditingVisitId(null)}
                        placeId={placeId}
                        visit={visit}
                      />
                    ) : (
                      <div className="p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs text-muted-foreground">
                                {formatPlaceDate(visit.date)}
                              </span>
                              <span className="font-medium text-foreground">
                                {visit.title ?? 'Visit'}
                              </span>
                              {visit.visitRating != null ? (
                                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                  <Star aria-hidden className="size-3.5" />
                                  {visit.visitRating}
                                </span>
                              ) : null}
                            </div>
                            {visit.description ? (
                              <p className="mt-1 text-sm text-muted-foreground">
                                {visit.description}
                              </p>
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
                          <div className="flex shrink-0 gap-1">
                            <Button
                              aria-label="Edit visit"
                              onClick={() => {
                                setShowLogVisit(false);
                                setEditingVisitId(visit.id);
                              }}
                              size="icon-sm"
                              variant="ghost"
                            >
                              <Pencil className="size-4" />
                            </Button>
                            <Button
                              aria-label="Delete visit"
                              disabled={deleteVisit.isPending}
                              onClick={() => deleteVisit.mutate(visit.id)}
                              size="icon-sm"
                              variant="ghost"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : null}
          </SectionCard>
        </div>

        <div className="flex flex-col gap-5">
          <SectionCard index={0}>
            <div className="border-b border-border px-5 py-4">
              <h2 className="font-mono text-[11px] tracking-[0.16em] text-muted-foreground uppercase">
                Lists
              </h2>
            </div>
            <div className="flex flex-col gap-1 p-2">
              {(lists.data ?? []).length === 0 ? (
                <PanelState
                  title="No lists yet"
                  description="Create one to start grouping places."
                  action={
                    <Button asChild size="sm" variant="secondary">
                      <Link to="/places/lists">New list</Link>
                    </Button>
                  }
                />
              ) : (
                (lists.data ?? []).map((list) => {
                  const checked = containingIds.has(list.id);
                  return (
                    <button
                      aria-pressed={checked}
                      className="flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors hover:bg-muted"
                      disabled={addToLists.isPending || removeFromList.isPending}
                      key={list.id}
                      onClick={() => toggleList(list.id)}
                      type="button"
                    >
                      <span className="min-w-0 truncate font-medium">{list.name}</span>
                      {checked ? <Check aria-hidden className="size-4 text-foreground" /> : null}
                    </button>
                  );
                })
              )}
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
