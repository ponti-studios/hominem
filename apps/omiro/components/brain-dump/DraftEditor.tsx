import { ScrollView } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { BottomSheet } from '~/components/ui/bottom-sheet';
import { Button } from '~/components/ui/button';
import { DateRow, InputRow, RowGroup } from '~/components/ui/screen-kit';

import { moveToDay, type Draft } from './brain-dump-model';

function Fields({ draft, onChange }: { draft: Draft; onChange: (draft: Draft) => void }) {
  if (draft.kind === 'note') {
    return (
      <RowGroup>
        <InputRow
          maxLength={200}
          onChangeText={(title) => onChange({ ...draft, title })}
          placeholder="Title"
          testID="draft-title"
          value={draft.title}
        />
        <InputRow
          accessibilityLabel="Note"
          maxLength={50_000}
          multiline
          onChangeText={(content) => onChange({ ...draft, content })}
          placeholder="Note"
          testID="draft-content"
          value={draft.content}
        />
      </RowGroup>
    );
  }
  return (
    <RowGroup>
      <InputRow
        maxLength={120}
        onChangeText={(title) => onChange({ ...draft, title })}
        placeholder="Task"
        testID="draft-title"
        value={draft.title}
      />
      <InputRow
        accessibilityLabel="Details"
        maxLength={2000}
        multiline
        onChangeText={(description) => onChange({ ...draft, description })}
        placeholder="Details"
        testID="draft-description"
        value={draft.description}
      />
      <DateRow
        label="Due"
        onChange={(day) => onChange({ ...draft, dueAt: moveToDay(draft.dueAt, day) })}
        testID="draft-due"
        value={draft.dueAt ? new Date(draft.dueAt) : null}
      />
    </RowGroup>
  );
}

export function DraftEditor({
  draft,
  onChange,
  onClose,
}: {
  draft: Draft | null;
  onChange: (draft: Draft) => void;
  onClose: () => void;
}) {
  const styles = useStyles(() => ({
    scroll: { flexGrow: 0, flexShrink: 1 },
    content: { gap: 16 },
  }));
  return (
    <BottomSheet onClose={onClose} testID="draft-editor" visible={draft !== null}>
      {draft ? (
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          style={styles.scroll}
        >
          <AppText accessibilityRole="header" variant="title2">
            {draft.kind === 'task' ? 'Task' : 'Note'}
          </AppText>
          <Fields draft={draft} onChange={onChange} />
          <Button label="Done" onPress={onClose} testID="draft-done" />
        </ScrollView>
      ) : null}
    </BottomSheet>
  );
}
