import { useParams } from 'react-router';

import { PlacePage } from '~/modules/places/components/place-page';

export default function PlaceRoute() {
  const { placeId } = useParams();
  if (!placeId) return null;
  return <PlacePage placeId={placeId} />;
}
