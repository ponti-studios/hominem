import { describe, expect, it, vi } from 'vitest';

import { getNavigationTheme } from '~/components/navigation/navigation-theme';

vi.mock('expo-router', () => ({ DefaultTheme: { dark: false, colors: {}, fonts: {} } }));

const colors = {
  background: '#000',
  border: '#111',
  card: '#222',
  primary: '#333',
  foreground: '#fff',
};

describe('getNavigationTheme', () => {
  it('tells the native header when the app is dark', () => {
    expect(getNavigationTheme(true, colors).dark).toBe(true);
    expect(getNavigationTheme(false, colors).dark).toBe(false);
  });
});
