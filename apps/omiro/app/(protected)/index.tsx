import { Redirect } from 'expo-router';

import { readLastThread } from '~/services/navigation/launch-state';
import { getContentRoute, NEW_CHAT_ROUTE } from '~/services/navigation/routes';

// The app opens to the chat or note you had open last, or a new chat the first time.
export default function HomeRoute() {
  const last = readLastThread();
  return <Redirect href={last ? getContentRoute(last.kind, last.id) : NEW_CHAT_ROUTE} />;
}
