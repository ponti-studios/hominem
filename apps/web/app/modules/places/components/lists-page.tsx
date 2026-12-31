import { List } from '@ponti-studios/ui/data-display';
import { ListSkeleton, PanelState } from '@ponti-studios/ui/feedback';
import { TextAreaInput, TextInput } from '@ponti-studios/ui/forms';
import { PageHeader, SectionCard } from '@ponti-studios/ui/layout';
import { AddButton } from '@ponti-studios/ui/primitives';
import { List as ListIcon } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { RowLink } from '~/components/design/lists';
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

import { useCreatePlaceList, usePlaceLists } from '../hooks/use-places';

function CreateListDialog() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const createList = useCreatePlaceList();
  const navigate = useNavigate();
  const trimmedName = name.trim();

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!trimmedName) return;
    createList.mutate(
      {
        name: trimmedName,
        ...(description.trim() ? { description: description.trim() } : {}),
        isPublic,
      },
      {
        onSuccess: (list) => {
          setOpen(false);
          setName('');
          setDescription('');
          setIsPublic(false);
          void navigate(`/places/lists/${list.id}`);
        },
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <AddButton label="New list" />
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New list</DialogTitle>
        </DialogHeader>
        <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
          <TextInput
            label="Name"
            name="name"
            required
            placeholder="Best coffee in NYC"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <TextAreaInput
            label="Description"
            name="description"
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              checked={isPublic}
              className="size-4 accent-primary"
              onChange={(event) => setIsPublic(event.target.checked)}
              type="checkbox"
            />
            Anyone with the link can view this list
          </label>
          {createList.isError ? (
            <p className="text-sm text-destructive-text">Could not create that list.</p>
          ) : null}
          <DialogFooter>
            <Button disabled={createList.isPending || !trimmedName} type="submit">
              {createList.isPending ? 'Creating…' : 'Create list'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ListsPage() {
  const lists = usePlaceLists();
  const data = lists.data ?? [];

  return (
    <div>
      <PageHeader
        title="Lists"
        description="Named places, ready to share."
        actions={<CreateListDialog />}
      />
      <SectionCard index={0}>
        {lists.isPending ? <ListSkeleton rows={4} label="Loading lists" /> : null}
        {lists.isError ? (
          <PanelState
            title="Lists unavailable"
            action={
              <Button
                onClick={() => {
                  void lists.refetch();
                }}
                variant="secondary"
              >
                Try again
              </Button>
            }
          />
        ) : null}
        {!lists.isPending && !lists.isError && data.length === 0 ? (
          <PanelState
            description="Create a list, then add places to it from their page."
            icon={<ListIcon />}
            title="No lists yet"
            action={<CreateListDialog />}
          />
        ) : null}
        {data.length > 0 ? (
          <List.Items ariaLabel="Lists">
            {data.map((list) => (
              <li key={list.id}>
                <RowLink
                  to={`/places/lists/${list.id}`}
                  title={list.name}
                  subtitle={list.description ?? undefined}
                  badges={
                    list.isPublic ? (
                      <Badge variant="secondary">Public</Badge>
                    ) : !list.isOwnList ? (
                      <Badge variant="secondary">Shared with you</Badge>
                    ) : null
                  }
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
      <p className="mt-4 text-sm text-muted-foreground">
        Looking for invites?{' '}
        <Link className="underline underline-offset-4" to="/places/invites">
          See invitations
        </Link>
      </p>
    </div>
  );
}
