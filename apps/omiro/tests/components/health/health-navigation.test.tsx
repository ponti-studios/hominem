// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';

const { setSideDrawerOpen } = vi.hoisted(() => ({ setSideDrawerOpen: vi.fn() }));

vi.mock('expo-router', () => {
  const Stack = ({ children }: { children: ReactNode }) => <>{children}</>;
  Stack.Screen = ({
    name,
    options,
  }: {
    name: string;
    options: { headerLeft?: () => ReactNode };
  }) => <>{name === 'index' ? options.headerLeft?.() : null}</>;
  return { Stack };
});
vi.mock('~/components/navigation/native-header', () => ({ useNativeHeaderOptions: () => ({}) }));
vi.mock('~/components/navigation/side-drawer-store', () => ({ setSideDrawerOpen }));
vi.mock('~/components/navigation/floating-header', () => ({
  FloatingCircleButton: ({
    accessibilityLabel,
    onPress,
  }: {
    accessibilityLabel: string;
    onPress: () => void;
  }) => (
    <button data-variant="bordered" onClick={onPress}>
      {accessibilityLabel}
    </button>
  ),
}));
vi.mock('~/components/ui/icon-button', () => ({
  IconButton: ({
    accessibilityLabel,
    children,
    onPress,
    variant,
  }: {
    accessibilityLabel: string;
    children: ReactNode;
    onPress: () => void;
    variant: string;
  }) => (
    <button data-variant={variant} onClick={onPress}>
      {accessibilityLabel}
      {children}
    </button>
  ),
}));
vi.mock('~/components/ui/icon', () => ({ default: () => null }));

const { default: HealthLayout } = await import('~/app/(protected)/health/_layout');

it('opens the drawer from the Health root', () => {
  const { getByRole } = render(<HealthLayout />);
  fireEvent.click(getByRole('button', { name: 'Open menu' }));
  expect(setSideDrawerOpen).toHaveBeenCalledWith(true);
  expect(getByRole('button', { name: 'Open menu' }).getAttribute('data-variant')).toBe('plain');
});
