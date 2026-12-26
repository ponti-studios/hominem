import { memo } from 'react';
import { View } from 'react-native';

import type { VoiceResponseModality } from '~/components/composer/useVoiceComposerInput';
import t from '~/translations';

import type { ComposerProps, ComposerSubmitKind } from './composer.types';
import type { ComposerCapabilitiesVoiceInput } from './composerCapabilities.helpers';
import { ComposerSendButton } from './ComposerSendButton';
import { useComposerActions } from './useComposerActions';
import type { ComposerMessageStore } from './useComposerMessageStore';

const ACTION_SIZE = 40;

interface ComposerTrailingActionProps {
  composerProps: ComposerProps;
  messageStore: ComposerMessageStore;
  uploadedAttachmentCount: number;
  state: {
    isFocused: boolean;
    isInteractionBusy: boolean;
    isSubmitting: boolean;
    showAttachments: boolean;
  };
  canToggleVoice: boolean;
  voice: ComposerCapabilitiesVoiceInput & {
    handleVoicePress: (responseModality?: VoiceResponseModality) => void | Promise<void>;
  };
  onChangeMessage: (message: string) => void;
  onSubmit: (kind: ComposerSubmitKind, message: string, canSubmit: boolean) => void;
}

function ComposerTrailingActionComponent({
  composerProps,
  messageStore,
  uploadedAttachmentCount,
  state,
  canToggleVoice,
  voice,
  onChangeMessage,
  onSubmit,
}: ComposerTrailingActionProps) {
  const { canSubmit, hasContent, presentation } = useComposerActions({
    composerProps,
    messageStore,
    uploadedAttachmentCount,
    state,
    voice,
    onChangeMessage,
  });

  const generation = composerProps.mode === 'chat' ? composerProps.generation : undefined;
  if (generation) {
    return (
      <ComposerSendButton
        accessibilityLabel={t.chat.generation.stopA11y}
        disabled={generation.isStopping}
        icon="stop.fill"
        size={ACTION_SIZE}
        testID="chat-generation-stop"
        onPress={generation.onCancel}
      />
    );
  }

  const sendsVoice =
    composerProps.mode === 'chat' ||
    (composerProps.mode === 'inbox' && composerProps.entryMode === 'chat');
  const voiceToggleDisabled = !canToggleVoice;
  const recordingElsewhere = voice.isRecordingElsewhere;

  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {hasContent ? (
        <ComposerSendButton
          accessibilityLabel={
            presentation.submitAccessibilityLabel ??
            (state.isSubmitting ? t.chat.input.sendingA11y : t.chat.input.sendMessageA11y)
          }
          disabled={
            !canSubmit || (composerProps.mode === 'chat' && composerProps.isAwaitingApproval)
          }
          icon="arrow.up"
          isLoading={state.isSubmitting}
          size={ACTION_SIZE}
          testID={presentation.submitTestID}
          onPress={() =>
            onSubmit(presentation.primarySubmitKind, messageStore.getMessage(), canSubmit)
          }
        />
      ) : sendsVoice ? (
        <>
          <ComposerSendButton
            accessibilityLabel={
              recordingElsewhere
                ? t.inboxComposer.composer.recordingElsewhereA11y
                : t.inboxComposer.composer.startVoiceTextReplyA11y
            }
            disabled={voiceToggleDisabled}
            icon="mic.fill"
            size={ACTION_SIZE}
            testID="composer-mic-button"
            onPress={() => {
              void voice.handleVoicePress('text');
            }}
          />
          <ComposerSendButton
            accessibilityLabel={
              recordingElsewhere
                ? t.inboxComposer.composer.recordingElsewhereA11y
                : t.inboxComposer.composer.startVoiceReplyA11y
            }
            disabled={voiceToggleDisabled}
            icon="waveform"
            size={ACTION_SIZE}
            testID="composer-waveform-button"
            onPress={() => {
              void voice.handleVoicePress('audio');
            }}
          />
        </>
      ) : (
        <ComposerSendButton
          accessibilityLabel={
            recordingElsewhere
              ? t.inboxComposer.composer.recordingElsewhereA11y
              : t.inboxComposer.composer.startVoiceInputA11y
          }
          disabled={voiceToggleDisabled}
          icon="waveform"
          size={ACTION_SIZE}
          testID="composer-mic-button"
          onPress={() => {
            void voice.handleVoicePress();
          }}
        />
      )}
    </View>
  );
}

export const ComposerTrailingAction = memo(ComposerTrailingActionComponent);
