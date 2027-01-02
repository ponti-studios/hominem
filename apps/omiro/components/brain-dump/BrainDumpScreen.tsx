import * as Haptics from 'expo-haptics';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

import { ComposerDock, useComposerDockMetrics } from '~/components/composer/ComposerDock';
import { getDockKeyboardOffset } from '~/components/composer/composerDock.helpers';
import { useComposerDraft } from '~/components/composer/useComposerDraft';
import { useComposerMessageStore } from '~/components/composer/useComposerMessageStore';
import { useVoiceComposerInput } from '~/components/composer/useVoiceComposerInput';
import { getVoiceComposerErrorPresentation } from '~/components/composer/voiceComposerInput.helpers';
import { useStyles } from '~/components/theme';
import { Button } from '~/components/ui/button';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { Column, Row } from '~/components/ui/layout';
import { AppScreen, HeaderAction, Hero, Notice, RowGroup } from '~/components/ui/screen-kit';
import { TextField } from '~/components/ui/text-field';
import { VoiceRecordingPanel } from '~/components/voice/VoiceRecordingPanel';
import { useExtractBrainDump, useSaveBrainDump } from '~/services/capture/use-brain-dump';
import {
  clearBrainDumpDraft,
  readBrainDumpDraft,
  writeBrainDumpDraft,
} from '~/services/navigation/launch-state';

import { countLabel, MISSING_TEXT, toCommitInput, toDrafts, type Draft } from './brain-dump-model';
import { DraftEditor } from './DraftEditor';
import { DraftRow } from './DraftRow';
import { SavedRows } from './SavedRows';
import { useDrafts } from './use-drafts';

const MAX_LENGTH = 20_000;
const ENTIRE = (message: string) => message;

function messageOf(error: unknown) {
  return error instanceof Error && error.message ? error.message : 'Something went wrong.';
}

function Compose({
  draft,
  error,
  onOrganize,
  organizing,
}: {
  draft: ReturnType<typeof useComposerDraft>;
  error: string | null;
  onOrganize: () => void;
  organizing: boolean;
}) {
  const { restingInset } = useComposerDockMetrics();
  const text = useComposerMessageStore(draft.store, ENTIRE);
  const voice = useVoiceComposerInput({
    getMessage: draft.getMessage,
    setMessage: draft.setMessage,
  });
  const styles = useStyles((theme) => ({
    fill: { flex: 1 },
    input: {
      borderRadius: 0,
      flex: 1,
      lineHeight: 26,
      paddingHorizontal: theme.spacing['2xl'],
      paddingTop: 12,
      textAlignVertical: 'top',
    },
    mic: { borderRadius: theme.borderRadii.pill },
  }));
  const transcribing = voice.isStopping || voice.isTranscribing;
  const notice = voice.error ? getVoiceComposerErrorPresentation(voice.error.code).message : error;

  return (
    <KeyboardAvoidingView
      automaticOffset
      behavior="padding"
      keyboardVerticalOffset={-getDockKeyboardOffset(restingInset)}
      style={styles.fill}
      testID="brain-dump-compose"
    >
      <TextField
        accessibilityLabel="Brain dump"
        autoFocus
        editable={!organizing}
        focusBorder={false}
        maxLength={MAX_LENGTH}
        multiline
        onChangeText={draft.setMessage}
        placeholder="What’s on your mind?"
        style={styles.input}
        testID="brain-dump-text"
        value={text}
      />
      <ComposerDock inFlow restingInset={restingInset}>
        <Column gap={10}>
          {notice ? <Notice>{notice}</Notice> : null}
          {voice.isRecording || transcribing ? (
            <VoiceRecordingPanel
              isTranscribing={transcribing}
              liveTranscript={voice.liveTranscript}
              onCancel={() => {
                void voice.cancelVoiceRecording();
              }}
              onDone={() => {
                void voice.handleVoicePress();
              }}
              startedAt={voice.recordingStartedAt}
            />
          ) : (
            <Row align="center" gap={10}>
              <IconButton
                accessibilityLabel="Dictate"
                disabled={organizing || voice.isRecordingElsewhere}
                onPress={() => {
                  void voice.handleVoicePress();
                }}
                size="lg"
                style={styles.mic}
                testID="brain-dump-dictate"
                variant="tonal"
              >
                <AppIcon name="mic.fill" size={20} />
              </IconButton>
              <Column fill>
                <Button
                  disabled={!text.trim()}
                  label="Organize"
                  loading={organizing}
                  onPress={onOrganize}
                  testID="brain-dump-organize"
                />
              </Column>
            </Row>
          )}
        </Column>
      </ComposerDock>
    </KeyboardAvoidingView>
  );
}

function Review({
  drafts,
  error,
  onEditText,
  onSave,
  question,
  saving,
}: {
  drafts: ReturnType<typeof useDrafts>;
  error: string | null;
  onEditText: () => void;
  onSave: () => void;
  question: string | undefined;
  saving: boolean;
}) {
  const { restingInset } = useComposerDockMetrics();
  const tasks = drafts.drafts.filter((draft) => draft.kind === 'task');
  const notes = drafts.drafts.filter((draft) => draft.kind === 'note');
  const empty = drafts.drafts.length === 0;
  const rows = (items: Draft[]) =>
    items.map((draft) => (
      <DraftRow
        draft={draft}
        key={draft.id}
        onChange={drafts.change}
        onEdit={() => drafts.edit(draft.id)}
      />
    ));
  return (
    <>
      <Column fill>
        <AppScreen testID="brain-dump-review">
          <Hero
            muted={empty}
            overline="Found"
            sub={question}
            value={empty ? 'Nothing to save' : countLabel(tasks.length, notes.length)}
          />
          <RowGroup title={tasks.length > 0 ? 'Tasks' : undefined}>{rows(tasks)}</RowGroup>
          <RowGroup title={notes.length > 0 ? 'Notes' : undefined}>{rows(notes)}</RowGroup>
        </AppScreen>
      </Column>
      <ComposerDock inFlow restingInset={restingInset}>
        <Column gap={10}>
          {error ? <Notice>{error}</Notice> : null}
          {empty ? (
            <Button label="Edit" onPress={onEditText} testID="brain-dump-edit" />
          ) : (
            <Button
              disabled={drafts.selectedCount === 0}
              label={`Save ${drafts.selectedCount}`}
              loading={saving}
              onPress={onSave}
              testID="brain-dump-save"
            />
          )}
        </Column>
      </ComposerDock>
      <DraftEditor
        draft={drafts.editing}
        onChange={drafts.change}
        onClose={() => drafts.edit(null)}
      />
    </>
  );
}

/** Everything on someone's mind, sorted into tasks and notes that are saved once they are chosen. */
export function BrainDumpScreen() {
  const router = useRouter();
  const [initialMessage] = useState(readBrainDumpDraft);
  const draft = useComposerDraft({ initialMessage, onDraftChange: writeBrainDumpDraft });
  const drafts = useDrafts(() => []);
  const extract = useExtractBrainDump();
  const save = useSaveBrainDump();
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saved = save.data;

  async function organize() {
    setError(null);
    try {
      const { proposal } = await extract.mutateAsync(draft.getMessage().trim());
      drafts.replace(toDrafts(proposal));
      setReviewing(true);
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  async function saveChosen() {
    const input = toCommitInput(drafts.drafts);
    if (!input) {
      setError(MISSING_TEXT);
      return;
    }
    setError(null);
    try {
      await save.mutateAsync({
        ...input,
        ...(extract.data ? { captureId: extract.data.captureId } : {}),
      });
      clearBrainDumpDraft();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  function editText() {
    setError(null);
    setReviewing(false);
  }

  const canGoBack = reviewing && !saved;
  return (
    <Column fill testID="brain-dump-screen">
      <Stack.Screen
        options={{
          // A swipe down would drop the choices made so far.
          gestureEnabled: !canGoBack,
          headerLeft: () =>
            canGoBack ? (
              <HeaderAction
                icon="chevron.left"
                label="Back"
                onPress={editText}
                testID="brain-dump-back"
              />
            ) : (
              <HeaderAction
                icon="xmark"
                label="Close"
                onPress={() => router.back()}
                testID="brain-dump-close"
              />
            ),
          headerTransparent: false,
        }}
      />
      {saved ? (
        <AppScreen>
          <Hero overline="Brain dump" value="Saved" />
          <SavedRows
            onOpen={(route) => {
              router.back();
              router.push(route);
            }}
            saved={saved}
          />
        </AppScreen>
      ) : reviewing ? (
        <Review
          drafts={drafts}
          error={error}
          onEditText={editText}
          onSave={() => {
            void saveChosen();
          }}
          question={extract.data?.proposal.question}
          saving={save.isPending}
        />
      ) : (
        <Compose
          draft={draft}
          error={error}
          onOrganize={() => {
            void organize();
          }}
          organizing={extract.isPending}
        />
      )}
    </Column>
  );
}
