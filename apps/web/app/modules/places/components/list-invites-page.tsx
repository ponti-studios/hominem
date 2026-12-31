import { ListSkeleton, PanelState } from '@ponti-studios/ui/feedback';
import { TextInput } from '@ponti-studios/ui/forms';
import { PageHeader, SectionCard } from '@ponti-studios/ui/layout';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';

import {
  useCreatePlaceInvite,
  useDeletePlaceInvite,
  useListInvites,
  usePlaceList,
} from '../hooks/use-places';
import { formatPlaceDate } from '../lib/format';
import { CopyLinkButton } from './share-link';

export function ListInvitesPage({ listId }: { listId: string }) {
  const list = usePlaceList(listId);
  const invites = useListInvites(listId);
  const createInvite = useCreatePlaceInvite(listId);
  const deleteInvite = useDeletePlaceInvite(listId);
  const [email, setEmail] = useState('');

  const listName = list.data?.name ?? 'List';
  const inviteList = invites.data ?? [];

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) return;
    createInvite.mutate({ invitedUserEmail: trimmed }, { onSuccess: () => setEmail('') });
  }

  return (
    <div>
      <div className="mb-2">
        <Link
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          to={`/places/lists/${listId}`}
        >
          <ArrowLeft aria-hidden className="size-4" /> {listName}
        </Link>
      </div>
      <PageHeader title="Sent invites" description={`People invited to ${listName}.`} />
      <SectionCard index={0}>
        <form className="flex flex-wrap items-end gap-2 p-4" onSubmit={handleSubmit}>
          <div className="min-w-56 flex-1">
            <TextInput
              label="Email"
              name="inviteEmail"
              type="email"
              placeholder="friend@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <Button
            className="h-10 px-4"
            disabled={createInvite.isPending || !email.trim()}
            type="submit"
          >
            {createInvite.isPending ? 'Inviting…' : 'Send invite'}
          </Button>
        </form>
        {invites.isPending ? <ListSkeleton rows={2} label="Loading invites" /> : null}
        {!invites.isPending && inviteList.length === 0 ? (
          <PanelState
            title="No invites sent"
            description="Invite someone by email to collaborate on this list."
          />
        ) : null}
        {inviteList.length > 0 ? (
          <ul aria-label="Sent invites" className="divide-y divide-border border-t border-border">
            {inviteList.map((invite) => (
              <li className="flex items-center justify-between gap-3 px-4 py-3" key={invite.id}>
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">
                    {invite.invitedUserEmail ?? 'Friend'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Sent {formatPlaceDate(invite.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={invite.status === 'accepted' ? 'default' : 'secondary'}>
                    {invite.status}
                  </Badge>
                  {invite.status === 'pending' ? (
                    <CopyLinkButton
                      ariaLabel={`Copy invite link for ${invite.invitedUserEmail ?? 'invitee'}`}
                      path={`/share/invite/${invite.token}`}
                    />
                  ) : null}
                  <Button
                    aria-label="Revoke invite"
                    disabled={deleteInvite.isPending}
                    onClick={() => deleteInvite.mutate(invite.id)}
                    size="icon-sm"
                    variant="ghost"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </SectionCard>
    </div>
  );
}
