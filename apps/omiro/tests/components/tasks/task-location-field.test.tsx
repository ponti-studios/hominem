// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const openUrl = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const fetchMock = vi.hoisted(() => vi.fn());

vi.mock('expo-linking', () => ({ openURL: openUrl }));
vi.mock('expo-image', () => ({
  Image: ({
    accessibilityLabel,
    source,
  }: {
    accessibilityLabel?: string;
    source?: { uri?: string };
  }) => <img alt={accessibilityLabel ?? ''} src={source?.uri} />,
}));
vi.mock('react-native', () => ({
  Pressable: ({
    accessibilityLabel,
    children,
    onPress,
    testID,
  }: {
    accessibilityLabel?: string;
    children: React.ReactNode;
    onPress?: () => void;
    testID?: string;
  }) => (
    <button aria-label={accessibilityLabel} data-testid={testID} onClick={onPress} type="button">
      {children}
    </button>
  ),
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  View: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <div data-testid={testID}>{children}</div>
  ),
}));
vi.mock('~/components/theme', async () => (await import('../../mocks/theme')).themeModuleMock);
vi.mock('~/components/ui', async () => {
  const React = await import('react');
  return {
    TextField: React.forwardRef(function MockTextField(
      {
        accessibilityLabel,
        onBlur,
        onChangeText,
        onFocus,
        onSubmitEditing,
        placeholder,
        testID,
        value,
      }: {
        accessibilityLabel?: string;
        onBlur?: () => void;
        onChangeText?: (value: string) => void;
        onFocus?: () => void;
        onSubmitEditing?: () => void;
        placeholder?: string;
        testID?: string;
        value: string;
      },
      ref,
    ) {
      React.useImperativeHandle(ref, () => ({ blur: () => {} }));
      return (
        <input
          aria-label={accessibilityLabel}
          data-testid={testID}
          onBlur={onBlur}
          onChange={(event) => onChangeText?.(event.target.value)}
          onFocus={onFocus}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              onSubmitEditing?.();
            }
          }}
          placeholder={placeholder}
          value={value}
        />
      );
    }),
  };
});
vi.mock('~/components/ui/icon', () => ({ default: () => null }));
vi.mock('~/env', () => ({ env: { EXPO_PUBLIC_GOOGLE_MAPS_API_KEY: '' } }));
vi.mock('@hominem/utils/google-maps', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@hominem/utils/google-maps')>()),
}));
vi.stubGlobal('fetch', fetchMock);

const { TaskLocationField } = await import('~/components/tasks/TaskLocationField');

afterEach(() => {
  cleanup();
  openUrl.mockClear();
  fetchMock.mockReset();
});

describe('TaskLocationField', () => {
  it('saves manual text and opens the Google Maps fallback preview', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    render(<TaskLocationField apiKey="" onSave={onSave} value="" />);

    const input = screen.getByLabelText('Location');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '  London, UK  ' } });
    fireEvent.blur(input);

    await waitFor(() => expect(onSave).toHaveBeenCalledWith('London, UK'));
    const map = await screen.findByTestId('task-location-map');
    expect(map).toBeDefined();
    expect(map.textContent).toContain('View on Google Maps');
    fireEvent.click(map);
    expect(openUrl).toHaveBeenCalledWith(
      'https://www.google.com/maps/search/?api=1&query=London%2C%20UK',
    );
  });

  it('suggests places, saves the formatted address, and shows the static map', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('places:autocomplete')) {
        return new Response(
          JSON.stringify({
            suggestions: [
              {
                placePrediction: {
                  placeId: 'place-1',
                  text: { text: '10 Downing Street, London, UK' },
                  structuredFormat: {
                    mainText: { text: '10 Downing Street' },
                    secondaryText: { text: 'London, UK' },
                  },
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/places/place-1')) {
        return new Response(
          JSON.stringify({
            formattedAddress: '10 Downing Street, London SW1A 2AA, UK',
            location: { latitude: 51.5034, longitude: -0.1276 },
          }),
          { status: 200 },
        );
      }
      return new Response(null, { status: 404 });
    });

    render(<TaskLocationField apiKey="test-key" onSave={onSave} value="" />);
    const input = screen.getByLabelText('Location');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '10 Downing' } });

    const suggestion = await screen.findByRole('button', { name: '10 Downing Street, London, UK' });
    fireEvent.click(suggestion);

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith('10 Downing Street, London SW1A 2AA, UK'),
    );
    const image = await screen.findByAltText(
      'Map preview for 10 Downing Street, London SW1A 2AA, UK',
    );
    expect(image.getAttribute('src')).toContain('maps.googleapis.com/maps/api/staticmap');
    expect(image.getAttribute('src')).toContain('center=51.5034%2C-0.1276');
  });
});
