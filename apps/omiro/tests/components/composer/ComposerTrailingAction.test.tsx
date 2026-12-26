// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ComposerProps, ComposerSubmitKind } from '~/components/composer/composer.types';
import { createComposerMessageStore } from '~/components/composer/useComposerMessageStore';

const mockState = vi.hoisted(() => ({ hasContent: false }));

vi.mock('react-native', () => ({
  View: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));

vi.mock('~/components/composer/useComposerActions', () => ({
  useComposerActions: () => ({
    canSubmit: true,
    hasContent: mockState.hasContent,
    presentation: {
      submitTestID: 'composer-submit',
      primarySubmitKind: 'message',
      submitAccessibilityLabel: undefined,
    },
  }),
}));

vi.mock('~/components/composer/ComposerSendButton', () => ({
  ComposerSendButton: ({
    accessibilityLabel,
    disabled,
    icon,
    onPress,
    testID,
  }: {
    accessibilityLabel: string;
    disabled?: boolean;
    icon: string;
    onPress: () => void;
    testID?: string;
  }) => (
    <button
      aria-label={accessibilityLabel}
      data-icon={icon}
      data-testid={testID}
      disabled={disabled}
      onClick={onPress}
      type="button"
    />
  ),
}));

const { ComposerTrailingAction } = await import('~/components/composer/ComposerTrailingAction');

type VoiceModality = 'text' | 'audio';

function trailingActionProps(
  composerProps: ComposerProps,
  options: { canToggleVoice?: boolean } = {},
) {
  const handleVoicePress = vi.fn((_modality?: VoiceModality): void => undefined);
  const props = {
    composerProps,
    messageStore: createComposerMessageStore(),
    uploadedAttachmentCount: 0,
    state: {
      isFocused: false,
      isInteractionBusy: false,
      isSubmitting: false,
      showAttachments: false,
    },
    canToggleVoice: options.canToggleVoice ?? true,
    voice: {
      isBusy: false,
      isRecording: false,
      isCleaningVoice: false,
      isRecordingElsewhere: false,
      handleVoicePress,
    },
    onChangeMessage: vi.fn(),
    onSubmit: vi.fn(
      (_kind: ComposerSubmitKind, _message: string, _canSubmit: boolean) => undefined,
    ),
  };
  return { handleVoicePress, props };
}

const chatComposerProps: ComposerProps = {
  mode: 'chat',
  chatId: 'chat-1',
  chatSend: { sendChatMessage: vi.fn(async () => {}), isChatSending: false },
};

const noteComposerProps: ComposerProps = {
  mode: 'inbox',
  entryMode: 'note',
  onDraftChange: vi.fn(),
  onClearDraft: vi.fn(),
};

describe('ComposerTrailingAction voice buttons', () => {
  beforeEach(() => {
    mockState.hasContent = false;
  });

  it('shows a mic for a text reply and a waveform for a spoken reply in chat', () => {
    const { handleVoicePress, props } = trailingActionProps(chatComposerProps);
    render(<ComposerTrailingAction {...props} />);

    const mic = screen.getByTestId('composer-mic-button');
    const waveform = screen.getByTestId('composer-waveform-button');
    expect(mic.getAttribute('aria-label')).toBe('Speak for a text reply');
    expect(mic.getAttribute('data-icon')).toBe('mic.fill');
    expect(waveform.getAttribute('aria-label')).toBe('Speak for a spoken reply');
    expect(waveform.getAttribute('data-icon')).toBe('waveform');

    fireEvent.click(mic);
    expect(handleVoicePress).toHaveBeenNthCalledWith(1, 'text');
    fireEvent.click(waveform);
    expect(handleVoicePress).toHaveBeenNthCalledWith(2, 'audio');
  });

  it('keeps a single voice button in inbox note mode', () => {
    const { handleVoicePress, props } = trailingActionProps(noteComposerProps);
    render(<ComposerTrailingAction {...props} />);

    const mic = screen.getByTestId('composer-mic-button');
    expect(mic.getAttribute('aria-label')).toBe('Talk to Omiro');
    expect(screen.queryByTestId('composer-waveform-button')).toBeNull();
    fireEvent.click(mic);
    expect(handleVoicePress).toHaveBeenCalledWith();
  });

  it('disables both voice buttons when voice cannot be toggled', () => {
    const { props } = trailingActionProps(chatComposerProps, { canToggleVoice: false });
    render(<ComposerTrailingAction {...props} />);

    expect(screen.getByTestId('composer-mic-button').getAttribute('disabled')).not.toBeNull();
    expect(screen.getByTestId('composer-waveform-button').getAttribute('disabled')).not.toBeNull();
  });
});
