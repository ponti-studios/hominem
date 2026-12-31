import type { Invite } from '@hominem/rpc/types';
import { ListSkeleton, PanelState } from '@ponti-studios/ui/feedback';
import { PageHeader, SectionCard } from '@ponti-studios/ui/layout';
import { Check, Mail, X } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { Badge } from '~/components/ui/badge';
import { Button } from '~/components/ui/button';

import {
  useAcceptPlaceInvite,
  useDeclinePlaceInvite,
  useDeletePlaceInvite,
  useReceivedPlaceInvites,
  useSentPlaceInvites,
} from '../hooks/use-places';
import { formatPlaceDate } from '../lib/format';
import { CopyLinkButton } from './share-link';

function ReceivedInviteRow({ invite }: { invite: Invite }) {
  const accept = useAcceptPlaceInvite();
  const decline = useDeclinePlaceInvite();
  const navigate = useNavigate();
  const pending = accept.isPending || decline.isPending;

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="font-medium text-foreground">{invite.list?.name ?? 'Shared list'}</p>
        <p className="text-sm text-muted-foreground">
          {invite.invitingUser?.name ?? invite.invitingUser?.email ?? 'Someone'} invited you
          {invite.invitedUserEmail ? ` · ${invite.invitedUserEmail}` : ''}
        </p>
      </div>
      <div className="flex gap-2">
        <Button
          disabled={pending}
          onClick={() =>
            accept.mutate(
              { listId: invite.listId, token: invite.token },
              { onSuccess: () => navigate(`/places/lists/${invite.listId}`) },
            )
          }
          size="sm"
        >
          <Check aria-hidden className="size-4" /> Accept
        </Button>
        <Button
          disabled={pending}
          onClick={() => decline.mutate({ listId: invite.listId, token: invite.token })}
          size="sm"
          variant="outline"
        >
          <X aria-hidden className="size-4" /> Decline
        </Button>
      </div>
    </li>
  );
}

function SentInviteRow({ invite }: { invite: Invite }) {
  const deleteInvite = useDeletePlaceInvite(invite.listId);
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <p className="truncate font-medium text-foreground">
          {invite.invitedUserEmail ?? 'Invited friend'}
        </p>
        <p className="truncate text-sm text-muted-foreground">
          {invite.list?.name ?? 'List'} · {formatPlaceDate(invite.createdAt)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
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
          <X aria-hidden className="size-4" />
        </Button>
      </div>
    </li>
  );
}

export function InvitesPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? undefined;
  const received = useReceivedPlaceInvites(token);
  const sent = useSentPlaceInvites();
  const receivedInvites = received.data ?? [];
  const sentInvites = sent.data ?? [];

  return (
    <div>
      <PageHeader
        title="Invites"
        description="Lists people have shared with you, and ones you've shared."
      />
      <div className="flex flex-col gap-5">
        <SectionCard index={0}>
          <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
            <h2 className="font-mono text-[11px] tracking-[0.16em] text-muted-foreground uppercase">
              Received
            </h2>
            <span className="text-sm text-muted-foreground tabular-nums">
              {receivedInvites.length}
            </span>
          </div>
          {received.isPending ? <ListSkeleton rows={2} label="Loading invites" /> : null}
          {!received.isPending && receivedInvites.length === 0 ? (
            <PanelState
              icon={<Mail />}
              title="No invites waiting"
              description="When someone invites you to collaborate on a list, it lands here."
            />
          ) : null}
          {receivedInvites.length > 0 ? (
            <ul aria-label="Received invites" className="divide-y divide-border">
              {receivedInvites.map((invite) => (
                <ReceivedInviteRow invite={invite} key={invite.id} />
              ))}
            </ul>
          ) : null}
        </SectionCard>

        <SectionCard index={1}>
          <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
            <h2 className="font-mono text-[11px] tracking-[0.16em] text-muted-foreground uppercase">
              Sent
            </h2>
            <span className="text-sm text-muted-foreground tabular-nums">{sentInvites.length}</span>
          </div>
          {sent.isPending ? <ListSkeleton rows={2} label="Loading sent invites" /> : null}
          {!sent.isPending && sentInvites.length === 0 ? (
            <PanelState
              title="Nothing sent yet"
              description="Open a list you own and invite someone by email."
              action={
                <Button asChild variant="secondary">
                  <Link to="/places/lists">Go to lists</Link>
                </Button>
              }
            />
          ) : null}
          {sentInvites.length > 0 ? (
            <ul aria-label="Sent invites" className="divide-y divide-border">
              {sentInvites.map((invite) => (
                <SentInviteRow invite={invite} key={invite.id} />
              ))}
            </ul>
          ) : null}
        </SectionCard>
      </div>
    </div>
  );
}
