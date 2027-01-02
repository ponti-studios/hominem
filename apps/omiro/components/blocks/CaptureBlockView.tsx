import type { CaptureBlock } from '@hominem/chat';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { MISSING_TEXT, toCommitInput, toDrafts } from '~/components/brain-dump/brain-dump-model';
import { DraftEditor } from '~/components/brain-dump/DraftEditor';
import { DraftRow } from '~/components/brain-dump/DraftRow';
import { SavedRows } from '~/components/brain-dump/SavedRows';
import { useDrafts } from '~/components/brain-dump/use-drafts';
import { hairline, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import { Column } from '~/components/ui/layout';
import { Notice } from '~/components/ui/screen-kit';
import { Surface } from '~/components/ui/surface';
import { useCaptureState, useSaveBrainDump } from '~/services/capture/use-brain-dump';
import t from '~/translations';

const COLLAPSED_ROWS = 5;

function useCardStyles() {
  return useStyles((theme) => ({
    card: { overflow: 'hidden' },
    divided: { borderTopColor: theme.colors.border, borderTopWidth: hairline },
  }));
}

/** Tasks and notes proposed in a reply. Nothing is saved until they are chosen here. */
export function CaptureBlockView({ block }: { block: CaptureBlock }) {
  const { captureId, question, title } = block.data;
  const router = useRouter();
  const styles = useCardStyles();
  const state = useCaptureState(captureId);
  const save = useSaveBrainDump();
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const { change, drafts, edit, editing, selectedCount } = useDrafts(() => toDrafts(block.data));
  const saved = save.data ?? state.data?.result;

  if (saved) {
    return (
      <Column gap={8} testID="block-capture-saved">
        <AppText accessibilityRole="header" variant="headline">
          Saved
        </AppText>
        <SavedRows onOpen={(route) => router.push(route)} saved={saved} />
      </Column>
    );
  }

  async function saveChosen() {
    const input = toCommitInput(drafts);
    if (!input) {
      setError(MISSING_TEXT);
      return;
    }
    setError(null);
    try {
      await save.mutateAsync({ ...input, captureId });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save these.');
    }
  }

  const shown = expanded ? drafts : drafts.slice(0, COLLAPSED_ROWS);
  return (
    <Surface shadow={false} style={styles.card} testID="block-capture">
      <Column gap={2} paddingHorizontal={16} paddingVertical={12}>
        <AppText accessibilityRole="header" variant="headline">
          {title}
        </AppText>
        {question ? (
          <AppText tone="mutedForeground" variant="subhead">
            {question}
          </AppText>
        ) : null}
      </Column>
      {shown.map((draft) => (
        <View key={draft.id} style={styles.divided}>
          <DraftRow draft={draft} onChange={change} onEdit={() => edit(draft.id)} />
        </View>
      ))}
      <Column gap={10} padding={12} style={styles.divided}>
        {error ? <Notice>{error}</Notice> : null}
        {drafts.length > COLLAPSED_ROWS ? (
          <Button
            label={expanded ? t.blocks.showLess : t.blocks.showAll(drafts.length)}
            onPress={() => setExpanded((current) => !current)}
            size="sm"
            testID="block-capture-toggle"
            variant="ghost"
          />
        ) : null}
        <Button
          disabled={selectedCount === 0}
          label={`Save ${selectedCount}`}
          loading={save.isPending || state.isPending}
          onPress={() => {
            void saveChosen();
          }}
          testID="block-capture-save"
        />
      </Column>
      <DraftEditor draft={editing} onChange={change} onClose={() => edit(null)} />
    </Surface>
  );
}
