import { useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';

import { confirmRemoval } from '~/components/places/prompts';
import { useAppTheme, useStyles } from '~/components/theme';
import { Button } from '~/components/ui/button';
import { ControlRow } from '~/components/ui/control-row';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { Column, Row } from '~/components/ui/layout';
import { GroupRow, RowGroup } from '~/components/ui/screen-kit';
import { TextField } from '~/components/ui/text-field';
import {
  useApplicationNotes,
  useDeleteApplicationNote,
  useSaveApplicationNote,
} from '~/services/career/use-application-notes';
import { useUpdateApplication } from '~/services/career/use-applications';

import { formatMoment } from './application-format';

function NoteEditor({
  busy,
  initial,
  onCancel,
  onDelete,
  onSave,
}: {
  busy: boolean;
  initial: string;
  onCancel: () => void;
  onDelete?: () => void;
  onSave: (content: string) => void;
}) {
  const { mutedForeground } = useAppTheme().colors;
  const [content, setContent] = useState(initial);
  const styles = useStyles(() => ({
    input: { fontSize: 17, minHeight: 92, paddingHorizontal: 0, textAlignVertical: 'top' },
    save: { alignSelf: 'auto' },
  }));
  return (
    <Column gap={8} paddingBottom={12} paddingHorizontal={16} paddingTop={4}>
      <TextField
        accessibilityLabel="Note"
        autoFocus
        focusBorder={false}
        multiline
        onChangeText={setContent}
        placeholder="Note"
        style={styles.input}
        testID="application-note-input"
        value={content}
      />
      <Row align="center" justify="space-between">
        <Row>
          <IconButton
            accessibilityLabel="Cancel"
            onPress={onCancel}
            size="md"
            testID="application-note-cancel"
            variant="plain"
          >
            <AppIcon name="xmark" size={18} tintColor={mutedForeground} />
          </IconButton>
          {onDelete ? (
            <IconButton
              accessibilityLabel="Delete note"
              onPress={() => confirmRemoval('Delete this note?', onDelete, { action: 'Delete' })}
              size="md"
              testID="application-note-delete"
              variant="plain"
            >
              <AppIcon name="trash" size={18} tintColor={mutedForeground} />
            </IconButton>
          ) : null}
        </Row>
        <Button
          disabled={!content.trim()}
          label="Save"
          loading={busy}
          onPress={() => onSave(content.trim())}
          size="sm"
          style={styles.save}
          testID="application-note-save"
        />
      </Row>
    </Column>
  );
}

const SUMMARY = 'summary';
const NEW = 'new';

/** Dated notes, led by the undated one kept on the application itself. */
export function ApplicationNotes({ id, summary }: { id: string; summary: string | null }) {
  const { mutedForeground } = useAppTheme().colors;
  const { data: notes = [], isError, isPending, refetch } = useApplicationNotes(id);
  const saveNote = useSaveApplicationNote(id);
  const deleteNote = useDeleteApplicationNote(id);
  const update = useUpdateApplication(id);
  const [editing, setEditing] = useState<string | null>(null);

  const close = () => setEditing(null);
  const saving = {
    onError: () => Alert.alert('Could not save this note'),
    onSuccess: close,
  };
  const deleting = {
    onError: () => Alert.alert('Could not delete this note'),
    onSuccess: close,
  };

  const rows = [...(summary ? [{ content: summary, createdAt: null, id: SUMMARY }] : []), ...notes];
  return (
    <RowGroup testID="application-notes" title="Notes">
      {rows.map((note) =>
        editing === note.id ? (
          <NoteEditor
            busy={saveNote.isPending || update.isPending}
            initial={note.content}
            key={note.id}
            onCancel={close}
            onDelete={() =>
              note.id === SUMMARY
                ? update.mutate({ notes: null }, deleting)
                : deleteNote.mutate(note.id, deleting)
            }
            onSave={(content) =>
              note.id === SUMMARY
                ? update.mutate({ notes: content }, saving)
                : saveNote.mutate({ content, noteId: note.id }, saving)
            }
          />
        ) : (
          <ControlRow
            hint="Edits this note"
            key={note.id}
            onPress={() => setEditing(note.id)}
            subtitle={note.createdAt ? formatMoment(note.createdAt) : undefined}
            testID={`application-note-${note.id}`}
            title={note.content}
          />
        ),
      )}
      {isPending ? (
        <View style={{ paddingVertical: 14 }}>
          <ActivityIndicator color={mutedForeground} />
        </View>
      ) : null}
      {isError ? (
        <GroupRow
          muted
          onPress={() => {
            void refetch();
          }}
          testID="application-notes-retry"
          title="Notes unavailable. Try again"
        />
      ) : null}
      {editing === NEW ? (
        <NoteEditor
          busy={saveNote.isPending}
          initial=""
          onCancel={close}
          onSave={(content) => saveNote.mutate({ content }, saving)}
        />
      ) : (
        <GroupRow
          leading="plus"
          onPress={() => setEditing(NEW)}
          testID="application-note-add"
          title="Add note"
        />
      )}
    </RowGroup>
  );
}
