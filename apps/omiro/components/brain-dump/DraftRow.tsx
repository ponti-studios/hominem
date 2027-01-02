import { View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Checkbox } from '~/components/ui/checkbox';
import { PressableRow } from '~/components/ui/pressable-row';

import { dueLabel, type Draft } from './brain-dump-model';

function describe(draft: Draft) {
  if (draft.kind === 'task') {
    return {
      title: draft.title.trim() || 'Untitled task',
      detail: [draft.dueAt ? dueLabel(draft.dueAt) : null, draft.description.trim()]
        .filter(Boolean)
        .join(' · '),
    };
  }
  const title = draft.title.trim();
  const content = draft.content.trim() || 'Empty note';
  return title ? { title, detail: content } : { title: content, detail: '' };
}

/** One proposed item: the box keeps or drops it, the text opens it for editing. */
export function DraftRow({
  draft,
  onChange,
  onEdit,
}: {
  draft: Draft;
  onChange: (draft: Draft) => void;
  onEdit: () => void;
}) {
  const styles = useStyles(() => ({
    row: { alignItems: 'center', flexDirection: 'row', paddingLeft: 14 },
    text: { flex: 1, gap: 2, minHeight: 52, minWidth: 0, justifyContent: 'center' },
    inset: { paddingHorizontal: 12, paddingVertical: 10 },
  }));
  const { detail, title } = describe(draft);
  const tone = draft.selected ? 'foreground' : 'mutedForeground';
  return (
    <View style={styles.row}>
      <Checkbox
        accessibilityLabel={`Keep ${title}`}
        checked={draft.selected}
        onToggle={() => onChange({ ...draft, selected: !draft.selected })}
        testID={`draft-keep-${draft.id}`}
      />
      <PressableRow
        accessibilityHint="Edits this"
        accessibilityLabel={[title, detail].filter(Boolean).join(', ')}
        onPress={onEdit}
        style={[styles.text, styles.inset]}
        testID={`draft-edit-${draft.id}`}
      >
        <AppText numberOfLines={3} tone={tone}>
          {title}
        </AppText>
        {detail ? (
          <AppText numberOfLines={2} tone="mutedForeground" variant="footnote">
            {detail}
          </AppText>
        ) : null}
      </PressableRow>
    </View>
  );
}
