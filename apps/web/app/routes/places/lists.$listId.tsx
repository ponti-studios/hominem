import { useParams } from 'react-router';

import { ListPage } from '~/modules/places/components/list-page';

export default function PlaceListRoute() {
  const { listId } = useParams();
  if (!listId) return null;
  return <ListPage listId={listId} />;
}
