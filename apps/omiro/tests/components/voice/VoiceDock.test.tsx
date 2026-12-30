// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('~/components/theme', () => ({
  useAppTheme: () => ({ colors: { primary: 'primary', primaryForeground: 'primaryForeground' } }),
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
    tint,
  }: {
    state: string;
    size: number;
    testID?: string;
    tint?: string;
  }) => (
    <span
      data-size={size}
      data-state={state}
      data-testid={testID ?? 'voice-orb'}
      data-tint={tint}
    />
  ),
}));
const announce = vi.hoisted(() => vi.fn());
vi.mock('react-native', () => ({
  AccessibilityInfo: { announceForAccessibility: announce },
  Pressable: ({
    children,
    disabled,
    onPress,
    testID,
    accessibilityLabel,
  }: {
    children: React.ReactNode;
    disabled?: boolean;
    onPress: () => void;
    testID?: string;
    accessibilityLabel?: string;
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
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  View: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
}));

const { VoiceDock } = await import('~/components/voice/VoiceDock');

describe('VoiceDock', () => {
  it('says it is listening and stops on tap', () => {
    const onStop = vi.fn();
    render(<VoiceDock state="listening" onStop={onStop} />);

    expect(screen.getByText('Listening…')).toBeTruthy();
    const orb = screen.getByTestId('voice-dock-orb');
    expect(orb.getAttribute('data-state')).toBe('listening');
    expect(orb.getAttribute('data-size')).toBe('36');
    expect(orb.getAttribute('data-tint')).toBe('primary');
    fireEvent.click(screen.getByTestId('voice-dock-stop'));
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('swaps the orb between its thinking and speaking states with the dock', () => {
    const { rerender } = render(<VoiceDock state="thinking" onStop={vi.fn()} />);
    expect(screen.getByTestId('voice-dock-orb').getAttribute('data-state')).toBe('thinking');

    rerender(<VoiceDock state="speaking" onStop={vi.fn()} />);
    expect(screen.getByTestId('voice-dock-orb').getAttribute('data-state')).toBe('speaking');
  });

  it('says it is thinking and cannot be stopped while the words are turned into text', () => {
    const onStop = vi.fn();
    render(<VoiceDock state="thinking" onStop={onStop} />);

    expect(screen.getByText('Thinking…')).toBeTruthy();
    const stop = screen.getByTestId('voice-dock-stop');
    expect(stop).toHaveProperty('disabled', true);
    fireEvent.click(stop);
    expect(onStop).not.toHaveBeenCalled();
  });

  it('offers cancel while listening and calls it without stopping', () => {
    const onStop = vi.fn();
    const onCancel = vi.fn();
    render(<VoiceDock state="listening" onStop={onStop} onCancel={onCancel} />);

    fireEvent.click(screen.getByTestId('voice-dock-cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onStop).not.toHaveBeenCalled();
  });

  it('has no cancel while thinking or speaking', () => {
    const { rerender } = render(<VoiceDock state="thinking" onStop={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByTestId('voice-dock-cancel')).toBeNull();
    rerender(<VoiceDock state="speaking" onStop={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByTestId('voice-dock-cancel')).toBeNull();
  });

  it('says it is speaking and stops the reply on tap', () => {
    const onStop = vi.fn();
    render(<VoiceDock state="speaking" onStop={onStop} />);

    expect(screen.getByText('Speaking…')).toBeTruthy();
    const stop = screen.getByTestId('voice-dock-stop');
    expect(stop.getAttribute('aria-label')).toBe('Stop speaking');
    fireEvent.click(stop);
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('offers pause and resume while speaking, and labels the paused state', () => {
    const onTogglePause = vi.fn();
    const { rerender } = render(
      <VoiceDock state="speaking" onStop={vi.fn()} onTogglePause={onTogglePause} />,
    );

    const pause = screen.getByTestId('voice-dock-pause');
    expect(pause.getAttribute('aria-label')).toBe('Pause speaking');
    expect(screen.getByTestId('icon-pause.fill')).toBeTruthy();
    fireEvent.click(pause);
    expect(onTogglePause).toHaveBeenCalledTimes(1);

    rerender(<VoiceDock state="speaking" paused onStop={vi.fn()} onTogglePause={onTogglePause} />);
    expect(screen.getByText('Paused')).toBeTruthy();
    expect(screen.getByTestId('voice-dock-orb').getAttribute('data-state')).toBe('idle');
    expect(screen.getByTestId('voice-dock-pause').getAttribute('aria-label')).toBe(
      'Resume speaking',
    );
    expect(screen.getByTestId('icon-play.fill')).toBeTruthy();
    expect(screen.getByTestId('voice-dock-stop').getAttribute('aria-label')).toBe('Stop speaking');
  });

  it('does not offer pause outside speaking or without a handler', () => {
    const { rerender } = render(
      <VoiceDock state="thinking" onStop={vi.fn()} onTogglePause={vi.fn()} />,
    );
    expect(screen.queryByTestId('voice-dock-pause')).toBeNull();

    rerender(<VoiceDock state="speaking" onStop={vi.fn()} />);
    expect(screen.queryByTestId('voice-dock-pause')).toBeNull();
  });

  it('announces each state to VoiceOver as the dock changes', () => {
    announce.mockClear();
    const { rerender } = render(<VoiceDock state="listening" onStop={vi.fn()} />);
    rerender(<VoiceDock state="thinking" onStop={vi.fn()} />);
    rerender(<VoiceDock state="speaking" onStop={vi.fn()} />);

    expect(announce.mock.calls.map(([text]) => text)).toEqual([
      'Listening…',
      'Thinking…',
      'Speaking…',
    ]);
  });

  it('does not repeat the announcement when it re-renders in the same state', () => {
    announce.mockClear();
    const { rerender } = render(<VoiceDock state="listening" onStop={vi.fn()} />);
    rerender(<VoiceDock state="listening" onStop={vi.fn()} onCancel={vi.fn()} />);

    expect(announce).toHaveBeenCalledTimes(1);
  });
});
