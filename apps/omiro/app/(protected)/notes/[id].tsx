import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

import { NoteScreen } from '~/components/inbox/NoteScreen';
import { writeLastThread } from '~/services/navigation/launch-state';

export default function NoteDetailRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  useEffect(() => {
    if (id) {
      writeLastThread({ kind: 'note', id });
    }
  }, [id]);

  return <NoteScreen />;
}
