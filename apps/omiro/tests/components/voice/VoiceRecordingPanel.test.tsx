// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import type React from 'react';
import { describe, expect, it, vi } from 'vitest';

const announce = vi.hoisted(() => vi.fn());

vi.mock('react-native', () => ({
  AccessibilityInfo: { announceForAccessibility: announce },
  ActivityIndicator: () => <span data-testid="spinner" />,
  Pressable: ({
    accessibilityLabel,
    children,
    disabled,
    onPress,
    testID,
  }: {
    accessibilityLabel?: string;
    children: React.ReactNode;
    disabled?: boolean;
    onPress?: () => void;
    testID?: string;
  }) => (
    <button
      aria-label={accessibilityLabel}
      data-testid={testID}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  ),
  ScrollView: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  View: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
}));
vi.mock('react-native-reanimated', () => ({
  default: {
    View: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  },
  useAnimatedStyle: (factory: () => unknown) => factory(),
  withRepeat: (value: unknown) => value,
  withTiming: (value: unknown) => value,
}));
vi.mock('~/components/theme/motion', () => ({
  easing: { breathe: {} },
  loop: { voice: 700 },
}));
vi.mock('~/components/composer/ComposerSendButton', () => ({
  ComposerSendButton: ({
    accessibilityLabel,
    icon,
    onPress,
    testID,
  }: {
    accessibilityLabel: string;
    icon: string;
    onPress: () => void;
    testID?: string;
  }) => (
    <button aria-label={accessibilityLabel} data-testid={testID} onClick={onPress}>
      {icon}
    </button>
  ),
}));
vi.mock('~/components/theme', () => ({
  useAppTheme: () => ({
    colors: {
      destructive: 'destructive',
      foreground: 'fg',
      mutedForeground: 'muted',
      primary: 'primary',
      primaryForeground: 'pfg',
    },
  }),
  useStyles: () => new Proxy({}, { get: () => ({}) }),
}));
vi.mock('~/components/ui/icon', () => ({
  default: ({ name }: { name: string }) => <span data-testid={`icon-${name}`} />,
}));
vi.mock('@thecharlesponti/waveform-react-native', () => ({
  VoiceOrb: ({
    state,
    size,
    testID,
    input,
    tint,
  }: {
    state: string;
    size: number;
    testID?: string;
    input?: { kind: string };
    tint?: string;
  }) => (
    <span
      data-input={input?.kind ?? 'none'}
      data-size={size}
      data-state={state}
      data-testid={testID ?? 'voice-orb'}
      data-tint={tint}
    />
  ),
}));
vi.mock('~/components/voice/useElapsedTimer', () => ({
  useElapsedTimer: () => '0:01',
}));
vi.mock('~/hooks/use-reduced-motion', () => ({ useReducedMotion: () => false }));

const { VoiceRecordingPanel } = await import('~/components/voice/VoiceRecordingPanel');

describe('VoiceRecordingPanel', () => {
  it('offers discard, pause, and send while capturing in chat', () => {
    const onCancel = vi.fn();
    const onDone = vi.fn();
    const togglePause = vi.fn();
    render(
      <VoiceRecordingPanel
        capture={{ paused: false, togglePause }}
        liveTranscript="Remind me tomorrow"
        onCancel={onCancel}
        onDone={onDone}
        startedAt={1}
      />,
    );

    expect(screen.getByText('Remind me tomorrow')).toBeTruthy();
    expect(screen.getByText('0:01')).toBeTruthy();
    const orb = screen.getByTestId('voice-recording-orb');
    expect(orb.getAttribute('data-state')).toBe('listening');
    expect(orb.getAttribute('data-size')).toBe('88');
    expect(orb.getAttribute('data-input')).toBe('microphone');
    expect(orb.getAttribute('data-tint')).toBe('primary');

    fireEvent.click(screen.getByRole('button', { name: 'Pause recording' }));
    expect(togglePause).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('voice-dock-cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('voice-dock-stop'));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('shows the paused state and offers resume', () => {
    const togglePause = vi.fn();
    render(
      <VoiceRecordingPanel
        capture={{ paused: true, togglePause }}
        onCancel={vi.fn()}
        onDone={vi.fn()}
        startedAt={1}
      />,
    );

    expect(screen.getByText('Paused')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Resume recording' }));
    expect(togglePause).toHaveBeenCalledTimes(1);
  });

  it('keeps the transcript visible while the stopped recording is transcribed', () => {
    render(
      <VoiceRecordingPanel
        capture={{ paused: false, togglePause: vi.fn() }}
        isTranscribing
        liveTranscript="The final words"
        onCancel={vi.fn()}
        onDone={vi.fn()}
        startedAt={1}
      />,
    );

    expect(screen.getByText('The final words')).toBeTruthy();
    expect(screen.getByTestId('composer-transcribing')).toBeTruthy();
    expect(screen.getByTestId('voice-transcribing-orb').getAttribute('data-state')).toBe(
      'thinking',
    );
    expect(screen.queryByTestId('voice-dock-pause')).toBeNull();
  });

  it('shows the listening orb while dictating into a notes draft too', () => {
    render(<VoiceRecordingPanel onCancel={vi.fn()} onDone={vi.fn()} startedAt={1} />);

    const orb = screen.getByTestId('voice-dictation-orb');
    expect(orb.getAttribute('data-state')).toBe('listening');
    expect(orb.getAttribute('data-input')).toBe('microphone');
    expect(screen.getByTestId('composer-stop-recording-button')).toBeTruthy();
  });
});
