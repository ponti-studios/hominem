import { Redirect } from 'expo-router';

import { readLastThread } from '~/services/navigation/launch-state';
import { getContentRoute, NEW_CHAT_ROUTE } from '~/services/navigation/routes';

export default function HomeRoute() {
  const last = readLastThread();
  return <Redirect href={last ? getContentRoute(last.kind, last.id) : NEW_CHAT_ROUTE} />;
}
