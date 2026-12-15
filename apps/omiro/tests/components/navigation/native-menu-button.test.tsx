// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';

const { setSideDrawerOpen } = vi.hoisted(() => ({ setSideDrawerOpen: vi.fn() }));
vi.mock('~/components/navigation/side-drawer-store', () => ({ setSideDrawerOpen }));
vi.mock('~/components/ui/icon', () => ({ default: () => null }));
vi.mock('~/components/ui/icon-button', () => ({
  IconButton: ({
    children,
    onPress,
    variant,
  }: {
    children: ReactNode;
    onPress: () => void;
    variant: string;
  }) => (
    <button onClick={onPress} data-variant={variant}>
      Open menu{children}
    </button>
  ),
}));

const { NativeMenuButton } = await import('~/components/navigation/native-menu-button');

it('opens the drawer without adding a custom button surface', () => {
  const { getByRole } = render(<NativeMenuButton testID="menu" />);
  const button = getByRole('button', { name: 'Open menu' });
  expect(button.getAttribute('data-variant')).toBe('plain');
  fireEvent.click(button);
  expect(setSideDrawerOpen).toHaveBeenCalledWith(true);
});
