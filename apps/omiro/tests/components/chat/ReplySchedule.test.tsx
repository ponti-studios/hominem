// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import type React from 'react';
import { describe, expect, it, vi } from 'vitest';

import { parseReplySchedule } from '~/components/chat/reply-schedule';

vi.mock('react-native', () => ({
  Pressable: ({
    accessibilityLabel,
    accessibilityState,
    children,
    onPress,
    testID,
  }: {
    accessibilityLabel?: string;
    accessibilityState?: { expanded?: boolean };
    children: React.ReactNode;
    onPress?: () => void;
    testID?: string;
  }) => (
    <button
      aria-expanded={accessibilityState?.expanded}
      aria-label={accessibilityLabel}
      data-testid={testID}
      onClick={onPress}
    >
      {children}
    </button>
  ),
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  View: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  useWindowDimensions: () => ({ fontScale: 1, width: 390 }),
}));
vi.mock('react-native-reanimated', () => ({
  default: {
    View: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  },
}));
vi.mock('~/components/theme', () => ({
  fontFamilies: { numeric: 'Geist Pixel Square' },
  useAppTheme: () => ({
    colors: { foreground: 'fg', mutedForeground: 'muted', primary: 'primary' },
  }),
}));
vi.mock('~/components/ui/icon', () => ({
  default: ({ name }: { name: string }) => <span data-testid={`icon-${name}`} />,
}));
vi.mock('~/hooks/use-reduced-motion', () => ({ useReducedMotion: () => false }));
vi.mock('~/components/theme/motion', () => ({
  transition: { fadeIn: {}, layout: {} },
}));

const { ReplySchedule } = await import('~/components/chat/ReplySchedule');

const schedule = parseReplySchedule(
  'Start at 9:30.\n\n- **9:30–11:30** Writing\n- **11:30 – 12:00** Walk\n\n**Why this time:** Before lunch.',
)!;

describe('ReplySchedule', () => {
  it('renders the schedule and exposes Why this time as its own button', () => {
    render(<ReplySchedule markdown={(value) => <span>{value}</span>} schedule={schedule} />);

    expect(screen.getByText('Start at 9:30.')).toBeTruthy();
    expect(screen.getByText('9:30 – 11:30')).toBeTruthy();
    expect(screen.getByText('Writing')).toBeTruthy();
    expect(screen.getByText('11:30 – 12:00')).toBeTruthy();
    expect(screen.getByText('Walk')).toBeTruthy();
    expect(screen.queryByText('Before lunch.')).toBeNull();

    const why = screen.getByRole('button', { name: 'Why this time' });
    expect(why.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(why);
    expect(screen.getByText('Before lunch.')).toBeTruthy();
    expect(why.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(why);
    expect(screen.queryByText('Before lunch.')).toBeNull();
  });
});
