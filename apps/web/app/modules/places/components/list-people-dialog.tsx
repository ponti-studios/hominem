import type { Invite, PlaceListUser } from '@hominem/rpc/types';
import { Send, Trash2, Users } from 'lucide-react';
import { useState } from 'react';

import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';

import {
  useCreatePlaceInvite,
  useDeletePlaceInvite,
  useListInvites,
  useRemovePlaceListCollaborator,
} from '../hooks/use-places';

export function ListPeopleDialog({
  listId,
  isOwnList,
  collaborators,
}: {
  listId: string;
  isOwnList: boolean;
  collaborators: ReadonlyArray<NonNullable<PlaceListUser>>;
}) {
  const invites = useListInvites(isOwnList ? listId : undefined);
  const createInvite = useCreatePlaceInvite(listId);
  const deleteInvite = useDeletePlaceInvite(listId);
  const removeCollaborator = useRemovePlaceListCollaborator(listId);
  const [inviteEmail, setInviteEmail] = useState('');
  const inviteList = invites.data ?? [];

  function handleInvite(event: React.FormEvent) {
    event.preventDefault();
    const email = inviteEmail.trim();
    if (!email) return;
    createInvite.mutate({ invitedUserEmail: email }, { onSuccess: () => setInviteEmail('') });
  }

  const hasPeople = collaborators.length > 0 || (isOwnList && inviteList.length > 0);

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button aria-label="People" size="icon-sm" title="People" variant="ghost">
          <Users aria-hidden className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>People</DialogTitle>
        </DialogHeader>

        {!hasPeople ? (
          <p className="text-sm text-muted-foreground">
            {isOwnList ? 'Only you so far.' : 'No collaborators yet.'}
          </p>
        ) : (
          <ul
            aria-label="People with access"
            className="divide-y divide-border overflow-hidden rounded-lg border border-border"
          >
            {collaborators.map((user) => (
              <li className="flex items-center justify-between gap-3 px-3 py-2.5" key={user.id}>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{user.name ?? user.email}</p>
                  <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                </div>
                {isOwnList ? (
                  <Button
                    aria-label={`Remove ${user.email ?? 'collaborator'}`}
                    disabled={removeCollaborator.isPending}
                    onClick={() => removeCollaborator.mutate(user.id)}
                    size="icon-sm"
                    variant="ghost"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                ) : null}
              </li>
            ))}
            {isOwnList
              ? inviteList.map((invite: Invite) => (
                  <li
                    className="flex items-center justify-between gap-3 px-3 py-2.5"
                    key={invite.id}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {invite.invitedUserEmail ?? 'Invited friend'}
                      </p>
                      <p className="text-xs text-muted-foreground capitalize">{invite.status}</p>
                    </div>
                    <Button
                      aria-label={`Revoke invite for ${invite.invitedUserEmail ?? 'invitee'}`}
                      disabled={deleteInvite.isPending}
                      onClick={() => deleteInvite.mutate(invite.id)}
                      size="icon-sm"
                      variant="ghost"
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </li>
                ))
              : null}
          </ul>
        )}

        {isOwnList ? (
          <form className="flex flex-col gap-2" onSubmit={handleInvite}>
            {createInvite.isError ? (
              <p className="text-sm text-destructive-text">Could not send that invite.</p>
            ) : null}
            <div className="relative">
              <Input
                aria-label="Email"
                className="h-10 pr-11"
                name="inviteEmail"
                onChange={(event) => setInviteEmail(event.target.value)}
                placeholder="friend@example.com"
                type="email"
                value={inviteEmail}
              />
              <Button
                aria-label={createInvite.isPending ? 'Sending invite' : 'Send invite'}
                className="absolute top-1/2 right-1 -translate-y-1/2"
                disabled={createInvite.isPending || !inviteEmail.trim()}
                size="icon-sm"
                title="Send invite"
                type="submit"
                variant="ghost"
              >
                <Send aria-hidden className="size-4" />
              </Button>
            </div>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
