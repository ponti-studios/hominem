import { PageHeader, SectionCard } from '@ponti-studios/ui/layout';
import { useNavigate } from 'react-router';

import { Button } from '~/components/ui/button';
import { userContext } from '~/lib/middleware';
import { useAcceptPlaceInvite, useDeclinePlaceInvite } from '~/modules/places/hooks/use-places';
import { createPlacesPublicServerClient } from '~/modules/places/lib/server-client';

import type { Route } from './+types/invite.$token';

export async function loader({ params, context }: Route.LoaderArgs) {
  const response = await createPlacesPublicServerClient().lists['invite-preview'].$get({
    query: { token: params.token },
  });
  if (response.status === 404) throw new Response('Invite not found', { status: 404 });
  if (!response.ok) throw new Response('Failed to load invite', { status: 500 });
  const preview = await response.json();
  if (!preview) throw new Response('Invite not found', { status: 404 });
  return {
    preview,
    token: params.token,
    isAuthenticated: Boolean(context.get(userContext)),
  };
}

export const meta: Route.MetaFunction = () => [{ title: 'Places invite' }];

export default function ShareInvitePage({ loaderData }: Route.ComponentProps) {
  const { preview, token, isAuthenticated } = loaderData;
  const navigate = useNavigate();
  const accept = useAcceptPlaceInvite();
  const decline = useDeclinePlaceInvite();
  const pending = accept.isPending || decline.isPending;
  const next = encodeURIComponent(`/places/invites?token=${token}`);

  return (
    <div>
      <PageHeader
        title={preview.listName}
        description={
          preview.invitedUserEmail
            ? `Invite for ${preview.invitedUserEmail}`
            : 'You were invited to collaborate on this list.'
        }
      />
      <SectionCard index={0}>
        <div className="flex flex-col gap-4 p-5">
          {preview.coverPhoto ? (
            <img
              alt=""
              className="aspect-[16/9] w-full rounded-lg object-cover"
              src={preview.coverPhoto}
            />
          ) : null}
          <p className="text-sm text-muted-foreground">
            You&apos;ve been invited to collaborate on this list.
            {preview.firstItemName ? ` It includes ${preview.firstItemName} and more.` : ''}
          </p>
          {isAuthenticated ? (
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={pending}
                onClick={() =>
                  accept.mutate(
                    { listId: preview.listId, token },
                    {
                      onSuccess: () => {
                        void navigate(`/places/lists/${preview.listId}`);
                      },
                    },
                  )
                }
                type="button"
              >
                {accept.isPending ? 'Accepting…' : 'Accept invite'}
              </Button>
              <Button
                disabled={pending}
                onClick={() =>
                  decline.mutate(
                    { listId: preview.listId, token },
                    {
                      onSuccess: () => {
                        void navigate('/places/invites');
                      },
                    },
                  )
                }
                type="button"
                variant="outline"
              >
                {decline.isPending ? 'Declining…' : 'Decline'}
              </Button>
            </div>
          ) : (
            <Button asChild>
              <a href={`/auth?next=${next}`}>Sign in to accept</a>
            </Button>
          )}
          {accept.isError || decline.isError ? (
            <p className="text-sm text-destructive-text">
              That didn&apos;t work. The invite may have been accepted or revoked, or it belongs to
              a different email address.
            </p>
          ) : null}
        </div>
      </SectionCard>
    </div>
  );
}
