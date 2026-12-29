import { useParams } from 'react-router';

import { ListInvitesPage } from '~/modules/places/components/list-invites-page';

export default function PlaceListInvitesRoute() {
  const { listId } = useParams();
  if (!listId) return null;
  return <ListInvitesPage listId={listId} />;
}
