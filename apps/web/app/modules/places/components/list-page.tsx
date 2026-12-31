import { List } from '@ponti-studios/ui/data-display';
import { ListSkeleton, PanelState } from '@ponti-studios/ui/feedback';
import { SelectField, TextAreaInput, TextInput } from '@ponti-studios/ui/forms';
import { PageHeader, SectionCard } from '@ponti-studios/ui/layout';
import { ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { DeleteButton } from '~/components/design/delete-button';
import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '~/components/ui/dialog';

import {
  useAddAnyPlaceToLists,
  useDeletePlaceList,
  useRemoveAnyPlaceFromList,
  usePlaceList,
  useSavedPlaces,
  useUpdatePlaceList,
} from '../hooks/use-places';
import { ListPeopleDialog } from './list-people-dialog';
import { CopyLinkButton } from './share-link';

function EditListDialog({
  listId,
  name,
  description,
  isPublic,
}: {
  listId: string;
  name: string;
  description: string | null;
  isPublic: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [nameValue, setNameValue] = useState(name);
  const [descriptionValue, setDescriptionValue] = useState(description ?? '');
  const [publicValue, setPublicValue] = useState(isPublic);
  const updateList = useUpdatePlaceList(listId);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setNameValue(name);
      setDescriptionValue(description ?? '');
      setPublicValue(isPublic);
    }
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = nameValue.trim();
    if (!trimmed) return;
    updateList.mutate(
      {
        name: trimmed,
        description: descriptionValue.trim() || null,
        isPublic: publicValue,
      },
      { onSuccess: () => setOpen(false) },
    );
  }

  return (
    <Dialog onOpenChange={handleOpenChange} open={open}>
      <DialogTrigger asChild>
        <Button aria-label="Edit list" size="icon-sm" variant="ghost">
          <Pencil className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit list</DialogTitle>
        </DialogHeader>
        <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
          <TextInput
            label="Name"
            name="name"
            required
            value={nameValue}
            onChange={(event) => setNameValue(event.target.value)}
          />
          <TextAreaInput
            label="Description"
            name="description"
            rows={3}
            value={descriptionValue}
            onChange={(event) => setDescriptionValue(event.target.value)}
          />
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              checked={publicValue}
              className="size-4 accent-primary"
              onChange={(event) => setPublicValue(event.target.checked)}
              type="checkbox"
            />
            Anyone with the link can view this list
          </label>
          {updateList.isError ? (
            <p className="text-sm text-destructive-text">Could not save changes.</p>
          ) : null}
          <DialogFooter>
            <Button disabled={updateList.isPending || !nameValue.trim()} type="submit">
              {updateList.isPending ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ListPage({ listId }: { listId: string }) {
  const navigate = useNavigate();
  const list = usePlaceList(listId);
  const places = useSavedPlaces();
  const addPlace = useAddAnyPlaceToLists();
  const removePlace = useRemoveAnyPlaceFromList();
  const deleteList = useDeletePlaceList(listId);
  const [selectedPlaceId, setSelectedPlaceId] = useState('');

  if (list.isPending) {
    return (
      <div>
        <PageHeader title="List" />
        <ListSkeleton rows={4} label="Loading list" />
      </div>
    );
  }
  if (list.isError || !list.data) {
    return (
      <div>
        <PageHeader title="List" />
        <PanelState
          title="List not found"
          action={
            <Button asChild variant="secondary">
              <Link to="/places/lists">All lists</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const data = list.data;
  const collaborators = data.users.filter(
    (user): user is NonNullable<typeof user> => user !== null,
  );
  const existingPlaceIds = new Set(data.places.map((place) => place.placeId));
  const availablePlaces = (places.data ?? []).filter((place) => !existingPlaceIds.has(place.id));
  const placeOptions = availablePlaces.map((place) => ({
    value: place.id,
    label: place.address ? `${place.name} — ${place.address}` : place.name,
  }));

  function handleAddPlace() {
    if (!selectedPlaceId) return;
    addPlace.mutate(
      { placeId: selectedPlaceId, listIds: [listId] },
      { onSuccess: () => setSelectedPlaceId('') },
    );
  }

  return (
    <div>
      <div className="mb-2">
        <Link
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          to="/places/lists"
        >
          <ArrowLeft aria-hidden className="size-4" /> Lists
        </Link>
      </div>
      <PageHeader
        title={data.name}
        description={data.description ?? undefined}
        badges={
          <>
            <Badge variant="secondary">{data.isPublic ? 'Public' : 'Private'}</Badge>
            {data.isOwnList ? null : <Badge variant="secondary">Shared with you</Badge>}
            <Badge variant="outline">
              {data.places.length} place{data.places.length === 1 ? '' : 's'}
            </Badge>
          </>
        }
        actions={
          <>
            <ListPeopleDialog
              collaborators={collaborators}
              isOwnList={data.isOwnList}
              listId={listId}
            />
            {data.isOwnList ? (
              <>
                {data.isPublic ? (
                  <CopyLinkButton
                    ariaLabel="Copy public link"
                    iconOnly
                    label="Copy public link"
                    path={`/share/list/${data.id}`}
                    variant="ghost"
                  />
                ) : null}
                <EditListDialog
                  description={data.description}
                  isPublic={data.isPublic}
                  listId={data.id}
                  name={data.name}
                />
                <DeleteButton
                  iconOnly
                  itemName={data.name}
                  variant="ghost"
                  onConfirm={async () => {
                    await deleteList.mutateAsync();
                    void navigate('/places/lists');
                  }}
                />
              </>
            ) : null}
          </>
        }
      />

      <div className="flex flex-col gap-5">
        <SectionCard index={0}>
          <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
            <h2 className="font-mono text-[11px] tracking-[0.16em] text-muted-foreground uppercase">
              Places
            </h2>
          </div>
          {data.places.length === 0 ? (
            <PanelState
              title="No places in this list"
              description="Add one of your saved places below."
            />
          ) : (
            <List.Items ariaLabel="List places">
              {data.places.map((place) => (
                <li
                  className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-b-0"
                  key={place.id}
                >
                  {place.imageUrl ? (
                    <img
                      alt=""
                      className="size-10 shrink-0 rounded-lg object-cover"
                      src={place.imageUrl}
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <Link
                      className="truncate font-medium text-foreground hover:underline"
                      to={`/places/${place.placeId}`}
                    >
                      {place.name}
                    </Link>
                    {place.address ? (
                      <p className="truncate text-sm text-muted-foreground">{place.address}</p>
                    ) : null}
                  </div>
                  <Button
                    aria-label={`Remove ${place.name} from list`}
                    disabled={removePlace.isPending}
                    onClick={() => removePlace.mutate({ placeId: place.placeId, listId })}
                    size="icon-sm"
                    variant="ghost"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </List.Items>
          )}
          {data.hasAccess ? (
            <div className="flex flex-wrap items-end gap-2 border-t border-border bg-muted/30 p-4">
              <div className="min-w-56 flex-1">
                <SelectField
                  label="Add a saved place"
                  name="placeId"
                  placeholder={placeOptions.length > 0 ? 'Choose a place…' : 'No more saved places'}
                  value={selectedPlaceId}
                  onChange={setSelectedPlaceId}
                  options={placeOptions}
                />
              </div>
              <Button
                className="h-10 px-4"
                disabled={!selectedPlaceId || addPlace.isPending}
                onClick={handleAddPlace}
                type="button"
              >
                {addPlace.isPending ? 'Adding…' : 'Add to list'}
              </Button>
            </div>
          ) : null}
        </SectionCard>
      </div>
    </div>
  );
}
