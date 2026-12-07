// Audio responses (`responseModality: 'audio'`) and walkie-talkie turns are approved product
// behaviour, ratified by the product owner on 2026-09-09. The composer is Omiro's own (this file
// and useVoiceComposerInput.ts), not a shared @hominem/chat controller, so its acceptance coverage
// lives here. Voice has no dedicated Retry action: a new listen attempt is the retry. Any new
// modality or auto-play trigger beyond what ships needs its own decision.
import { useCallback, useMemo, useState } from 'react';

import { deriveComposerBusyCapabilities } from '~/components/composer/composerCapabilities.helpers';
import { useComposerAttachments } from '~/components/composer/ComposerContext';
import { useComposerDraft } from '~/components/composer/useComposerDraft';
import { useVoiceComposerInput } from '~/components/composer/useVoiceComposerInput';

import type { ComposerEntryKind } from './composer.types';

interface UseComposerControllerOptions {
  initialMessage?: string;
  isSubmitting?: boolean;
  onDraftChange?: (message: string) => void;
  onClearDraft?: () => void;
  entryMode?: 'mixed' | ComposerEntryKind;
  defaultEntryKind?: ComposerEntryKind;
}

// Composes the composer's independent concerns -- draft text, attachments,
// voice input, focus -- into the derived capabilities and handlers Composer.tsx
// renders from. Submission (what happens on save/send) lives in
// useComposerSubmission, not here. Enhance is its own form-sheet route (see
// active-enhance-session.ts), not part of this controller.
//
// Deliberately doesn't read the draft message reactively: draft.store is an
// external store (see useComposerMessageStore.ts), and only the leaf that
// actually needs per-keystroke text (ComposerInput/ComposerToolbar)
// subscribes to it. Pulling draft.getMessage() into React state here would
// re-render every consumer of this hook -- the whole composer -- on every
// keystroke.
export function useComposerController({
  initialMessage,
  isSubmitting = false,
  onDraftChange,
  onClearDraft,
  entryMode = 'mixed',
  defaultEntryKind,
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
  const [manualEntryKind, setManualEntryKind] = useState<ComposerEntryKind | null>(
    entryMode === 'mixed' ? (defaultEntryKind ?? null) : entryMode,
  );

  const voice = useVoiceComposerInput({
    getMessage: draft.getMessage,
    setMessage: draft.setMessage,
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
    setManualEntryKind(entryMode === 'mixed' ? (defaultEntryKind ?? null) : entryMode);
  }, [clearAttachments, defaultEntryKind, draft.clearDraft, entryMode, onClearDraft]);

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
      entryMode,
      manualEntryKind,
      setManualEntryKind,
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
      entryMode,
      manualEntryKind,
      markAttachmentsSubmitted,
    ],
  );
}
