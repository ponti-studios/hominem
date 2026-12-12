import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

import { FloatingCircleButton, FloatingHeader } from '~/components/navigation/floating-header';
import { setSideDrawerOpen } from '~/components/navigation/side-drawer-store';
import { fontFamilies, useAppTheme, useStyles } from '~/components/theme';
import { getContentRoute } from '~/services/navigation/routes';
import { useCreateNote } from '~/services/notes/use-create-note';
import t from '~/translations';

// How long the text sits still before the note is made.
const SAVE_AFTER_MS = 800;

// A blank note: just a title and a body, nothing else. The note is made once there is a body,
// then this screen swaps itself for the note's own screen.
export function NewNoteScreen() {
  const router = useRouter();
  const { mutateAsync: createNote } = useCreateNote();
  const { mutedForeground, foreground } = useAppTheme().colors;
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const isSaving = useRef(false);
  const styles = useStyles((theme) => ({
    container: { backgroundColor: theme.colors.background, flex: 1 },
    content: { flex: 1, gap: 12, paddingHorizontal: 24, paddingTop: 16 },
    title: {
      color: theme.colors.foreground,
      fontFamily: fontFamilies.serif,
      fontSize: 32,
      lineHeight: 40,
      padding: 0,
    },
    body: {
      color: theme.colors.foreground,
      flex: 1,
      fontSize: 18,
      lineHeight: 30,
      padding: 0,
      textAlignVertical: 'top',
    },
  }));

  useEffect(() => {
    if (body.trim().length === 0) {
      return undefined;
    }
    const timer = setTimeout(() => {
      if (isSaving.current) {
        return;
      }
      isSaving.current = true;
      createNote({ text: body, title: title.trim() || undefined })
        .then((note) => router.replace(getContentRoute('note', note.id)))
        .catch(() => {
          isSaving.current = false;
        });
    }, SAVE_AFTER_MS);
    return () => clearTimeout(timer);
  }, [body, createNote, router, title]);

  return (
    <View style={styles.container} testID="new-note-screen">
      <FloatingHeader
        left=<FloatingCircleButton
          accessibilityLabel="Open menu"
          icon="line.3.horizontal"
          onPress={() => setSideDrawerOpen(true)}
          testID="new-note-menu-button"
        />
      />
      <KeyboardAvoidingView behavior="padding" style={styles.content}>
        <TextInput
          accessibilityLabel={t.sidebar.noteTitle}
          autoFocus
          cursorColor={foreground}
          onChangeText={setTitle}
          placeholder={t.sidebar.noteTitle}
          placeholderTextColor={mutedForeground}
          returnKeyType="next"
          style={styles.title}
          testID="new-note-title"
          value={title}
        />
        <TextInput
          accessibilityLabel={t.sidebar.noteBody}
          multiline
          onChangeText={setBody}
          placeholder={t.sidebar.noteBody}
          placeholderTextColor={mutedForeground}
          style={styles.body}
          testID="new-note-body"
          value={body}
        />
      </KeyboardAvoidingView>
    </View>
  );
}
