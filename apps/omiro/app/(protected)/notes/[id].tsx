import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

import { NoteScreen } from '~/components/inbox/NoteScreen';
import { NEW_NOTE_ID } from '~/hooks/use-note-editor';
import { writeLastThread } from '~/services/navigation/launch-state';

export default function NoteDetailRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  useEffect(() => {
    if (id && id !== NEW_NOTE_ID) {
      writeLastThread({ kind: 'note', id });
    }
  }, [id]);

  return <NoteScreen />;
}
