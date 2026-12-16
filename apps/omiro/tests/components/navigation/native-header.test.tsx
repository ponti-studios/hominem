// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

vi.mock('~/components/theme', () => ({
  fontFamilies: { sans: 'sans' },
  useAppTheme: () => ({ colors: { background: '#f7f4ed', foreground: '#111111' } }),
}));

const { useNativeHeaderOptions } = await import('~/components/navigation/native-header');

it('uses the app background when a native header is opaque', () => {
  const { result } = renderHook(() => useNativeHeaderOptions());
  const options = result.current;
  if (typeof options === 'function') {
    throw new Error('Expected static native header options');
  }
  expect(options.headerStyle).toEqual({ backgroundColor: '#f7f4ed' });
});
