import { useRouter } from 'expo-router';
import { useCallback } from 'react';

import { setActiveEnhanceSession } from '~/services/ai/active-enhance-session';

import type { ComposerProps } from './composer.types';
import {
  deriveComposerContentCapabilities,
  type ComposerCapabilitiesVoiceInput,
} from './composerCapabilities.helpers';
import { getComposerSubmissionConfig } from './composerSubmission.helpers';
import type { ComposerMessageStore } from './useComposerMessageStore';
import { useComposerMessageStore } from './useComposerMessageStore';

interface UseComposerActionsInput {
  composerProps: ComposerProps;
  messageStore: ComposerMessageStore;
  uploadedAttachmentCount: number;
  state: {
    isFocused: boolean;
    isInteractionBusy: boolean;
    showAttachments: boolean;
  };
  voice: ComposerCapabilitiesVoiceInput;
  onChangeMessage: (message: string) => void;
}

// What the tray and the trailing action both need to agree on: whether there is
// anything to send and which actions are allowed. Subscribes to the message store, so only the components that call
// it re-render while typing (see useComposerMessageStore.ts).
export function useComposerActions({
  composerProps,
  messageStore,
  uploadedAttachmentCount,
  state,
  voice,
  onChangeMessage,
}: UseComposerActionsInput) {
  const router = useRouter();
  const hasContent =
    useComposerMessageStore(messageStore, (value) => value.trim().length > 0) ||
    uploadedAttachmentCount > 0;
  const { canSubmit, canOpenEnhance } = deriveComposerContentCapabilities({
    hasContent,
    isFocused: state.isFocused,
    showAttachments: state.showAttachments,
    isInteractionBusy: state.isInteractionBusy,
    voice,
  });
  const presentation = getComposerSubmissionConfig(composerProps);

  const openEnhance = useCallback(() => {
    setActiveEnhanceSession({ getMessage: messageStore.getMessage, setMessage: onChangeMessage });
    router.push('/enhance-sheet');
  }, [messageStore.getMessage, onChangeMessage, router]);

  return { canOpenEnhance, canSubmit, hasContent, openEnhance, presentation };
}
