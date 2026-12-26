// Audio responses are approved behavior. Voice has no Retry action; a new listen is the retry.
// New modalities or auto-play triggers need a product decision.
import { useCallback, useMemo, useState } from 'react';

import { deriveComposerBusyCapabilities } from '~/components/composer/composerCapabilities.helpers';
import { useComposerAttachments } from '~/components/composer/ComposerContext';
import { useComposerDraft } from '~/components/composer/useComposerDraft';
import {
  useVoiceComposerInput,
  type VoiceResponseModality,
} from '~/components/composer/useVoiceComposerInput';

interface UseComposerControllerOptions {
  initialMessage?: string;
  isSubmitting?: boolean;
  onDraftChange?: (message: string) => void;
  onClearDraft?: () => void;
  onVoiceTranscribed?: (message: string) => void;
  captureVoiceRecording?: (
    fileUri: string,
    responseModality: VoiceResponseModality,
  ) => Promise<void>;
}

export function useComposerController({
  initialMessage,
  isSubmitting = false,
  onDraftChange,
  onClearDraft,
  onVoiceTranscribed,
  captureVoiceRecording,
}: UseComposerControllerOptions) {
  const draft = useComposerDraft({ initialMessage, onDraftChange });
  const { attachments, errors, isUploading, clearAttachments, markAttachmentsSubmitted } =
    useComposerAttachments();
  const uploadedAttachmentIds = useMemo(
    () =>
      attachments.flatMap((attachment) =>
        attachment.uploadedFile?.id ? [attachment.uploadedFile.id] : [],
      ),
    [attachments],
  );
  const attachedImages = useMemo(
    () =>
      attachments.flatMap((attachment) =>
        attachment.uploadedFile?.id && attachment.type === 'image' && attachment.localUri
          ? [{ id: attachment.uploadedFile.id, url: attachment.localUri }]
          : [],
      ),
    [attachments],
  );
  const voice = useVoiceComposerInput({
    getMessage: draft.getMessage,
    setMessage: draft.setMessage,
    onTranscribed: onVoiceTranscribed,
    ...(captureVoiceRecording ? { captureRecording: captureVoiceRecording } : {}),
  });

  const showAttachments = attachments.length > 0 || errors.length > 0 || isUploading;

  const [isFocused, setIsFocused] = useState(false);
  const handleInputFocus = useCallback(() => setIsFocused(true), []);
  const handleInputBlur = useCallback(() => setIsFocused(false), []);

  const { canPickMedia, canToggleVoice, isInteractionBusy } = deriveComposerBusyCapabilities({
    isSubmitting,
    isUploading,
    voice: {
      isBusy: voice.isBusy,
      isRecording: voice.isRecording,
      isCleaningVoice: voice.isCleaningVoice,
      isRecordingElsewhere: voice.isRecordingElsewhere,
    },
  });

  const clearComposer = useCallback(() => {
    draft.clearDraft();
    clearAttachments();
    onClearDraft?.();
  }, [clearAttachments, draft.clearDraft, onClearDraft]);

  return useMemo(
    () => ({
      messageStore: draft.store,
      getMessage: draft.getMessage,
      setMessage: draft.setMessage,
      isFocused,
      showAttachments,
      uploadedAttachmentIds,
      attachedImages,
      canPickMedia,
      canToggleVoice,
      isInteractionBusy,
      handleInputFocus,
      handleInputBlur,
      voice,
      clearComposer,
      markAttachmentsSubmitted,
    }),
    [
      draft.store,
      draft.getMessage,
      draft.setMessage,
      isFocused,
      showAttachments,
      uploadedAttachmentIds,
      attachedImages,
      canPickMedia,
      canToggleVoice,
      isInteractionBusy,
      handleInputFocus,
      handleInputBlur,
      voice,
      clearComposer,
      markAttachmentsSubmitted,
    ],
  );
}
