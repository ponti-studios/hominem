import { REPLY_STYLES } from '@hominem/chat/reply-profile';
import { useRouter } from 'expo-router';
import { memo, useState } from 'react';

import { ChatSettingsSheet } from '~/components/chat/chat-settings-sheet';
import { useChatReplyStyle } from '~/hooks/use-chat-reply-prefs';
import { BRAIN_DUMP_ROUTE } from '~/services/navigation/routes';
import { appendScannedText } from '~/services/system/scan-text';
import t from '~/translations';

import type { ComposerProps } from './composer.types';
import { ComposerAttachButton } from './ComposerAttachButton';
import type { ComposerCapabilitiesVoiceInput } from './composerCapabilities.helpers';
import { useComposerActions } from './useComposerActions';
import type { ComposerMessageStore } from './useComposerMessageStore';

interface ComposerPlusButtonProps {
  composerProps: ComposerProps;
  messageStore: ComposerMessageStore;
  uploadedAttachmentCount: number;
  state: {
    isFocused: boolean;
    isInteractionBusy: boolean;
    showAttachments: boolean;
  };
  canPickMedia: boolean;
  voice: ComposerCapabilitiesVoiceInput;
  onChangeMessage: (message: string) => void;
  onPlan: ((message: string) => void) | undefined;
}

function ComposerPlusButtonComponent({
  composerProps,
  messageStore,
  uploadedAttachmentCount,
  state,
  canPickMedia,
  voice,
  onChangeMessage,
  onPlan,
}: ComposerPlusButtonProps) {
  const { canOpenEnhance, canSubmit, hasContent, openEnhance } = useComposerActions({
    composerProps,
    messageStore,
    uploadedAttachmentCount,
    state,
    voice,
    onChangeMessage,
  });
  const router = useRouter();
  const [isReplyStyleOpen, setIsReplyStyleOpen] = useState(false);
  const replyStyleName = REPLY_STYLES[useChatReplyStyle()].name;
  const isChat = composerProps.mode === 'chat' || composerProps.entryMode === 'chat';
  const isPlanning = composerProps.mode === 'inbox' && composerProps.isPlanning;

  return (
    <>
      <ComposerAttachButton
        disabled={!canPickMedia}
        extraOptions={[
          {
            key: 'brain-dump',
            icon: 'brain' as const,
            label: t.inboxComposer.composer.brainDump,
            onPress: () => router.push(BRAIN_DUMP_ROUTE),
          },
          ...(hasContent && canOpenEnhance
            ? [
                {
                  key: 'enhance',
                  icon: 'wand.and.sparkles' as const,
                  label: t.inboxComposer.composer.enhanceTextA11y,
                  onPress: openEnhance,
                },
              ]
            : []),
          ...(hasContent && onPlan && canSubmit && !isPlanning
            ? [
                {
                  key: 'plan',
                  icon: 'calendar.badge.plus' as const,
                  label: t.inboxComposer.composer.planA11y,
                  onPress: () => onPlan(messageStore.getMessage()),
                },
              ]
            : []),
          ...(isChat
            ? [
                {
                  key: 'reply-style',
                  icon: 'slider.horizontal.3' as const,
                  label: `${t.chat.settings.replyStyleLabel}: ${replyStyleName}`,
                  onPress: () => setIsReplyStyleOpen(true),
                },
              ]
            : []),
        ]}
        onInsertText={(text) => onChangeMessage(appendScannedText(messageStore.getMessage(), text))}
      />
      <ChatSettingsSheet onClose={() => setIsReplyStyleOpen(false)} visible={isReplyStyleOpen} />
    </>
  );
}

export const ComposerPlusButton = memo(ComposerPlusButtonComponent);
