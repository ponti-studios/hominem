import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

import { ChatScreen } from '~/components/inbox/ChatScreen';
import { writeLastThread } from '~/services/navigation/launch-state';
import { NEW_CHAT_ROUTE } from '~/services/navigation/routes';

export default function ChatDetailRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  useEffect(() => {
    if (id) {
      writeLastThread({ kind: 'chat', id });
    }
  }, [id]);

  if (!id) {
    return <Redirect href={NEW_CHAT_ROUTE} />;
  }

  return <ChatScreen id={id} />;
}
