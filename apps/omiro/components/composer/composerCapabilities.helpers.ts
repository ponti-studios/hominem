export interface ComposerCapabilitiesVoiceInput {
  isBusy: boolean;
  isRecording: boolean;
  isCleaningVoice: boolean;
  isRecordingElsewhere: boolean;
}

export interface ComposerBusyCapabilitiesInput {
  isSubmitting: boolean;
  isUploading: boolean;
  voice: ComposerCapabilitiesVoiceInput;
}

export interface ComposerBusyCapabilities {
  canPickMedia: boolean;
  canToggleVoice: boolean;
  isInteractionBusy: boolean;
}

export function deriveComposerBusyCapabilities({
  isSubmitting,
  isUploading,
  voice,
}: ComposerBusyCapabilitiesInput): ComposerBusyCapabilities {
  const isInteractionBusy = isSubmitting || isUploading || voice.isBusy;
  const canPickMedia = !isInteractionBusy;
  const canToggleVoice =
    voice.isRecording ||
    (!isInteractionBusy && !voice.isCleaningVoice && !voice.isRecordingElsewhere);

  return { canPickMedia, canToggleVoice, isInteractionBusy };
}

export interface ComposerContentCapabilitiesInput {
  hasContent: boolean;
  isFocused: boolean;
  showAttachments: boolean;
  isInteractionBusy: boolean;
  voice: Pick<ComposerCapabilitiesVoiceInput, 'isRecording' | 'isCleaningVoice'>;
}

export interface ComposerContentCapabilities {
  canSubmit: boolean;
  canOpenEnhance: boolean;
  isColumnLayout: boolean;
}

export function deriveComposerContentCapabilities({
  hasContent,
  isFocused,
  showAttachments,
  isInteractionBusy,
  voice,
}: ComposerContentCapabilitiesInput): ComposerContentCapabilities {
  const canSubmit = hasContent && !isInteractionBusy;
  const canOpenEnhance = hasContent && !isInteractionBusy && !voice.isCleaningVoice;

  const isColumnLayout = isFocused || hasContent || showAttachments || voice.isRecording;

  return { canSubmit, canOpenEnhance, isColumnLayout };
}
