// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const appleMaps = vi.hoisted(() => ({
  searchAppleMapPlaces: vi.fn(),
  lookupAppleMapPlace: vi.fn(),
  renderAppleMapSnapshot: vi.fn(),
  appleMapsSearchUrl: (location: string) =>
    `https://maps.apple.com/?q=${encodeURIComponent(location.trim())}`,
}));
const openUrl = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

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
vi.mock('~/components/ui/text-field', async () => {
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
vi.mock('~/services/location/apple-maps', () => appleMaps);

const { TaskLocationField } = await import('~/components/tasks/TaskLocationField');

afterEach(() => {
  cleanup();
  openUrl.mockClear();
  appleMaps.searchAppleMapPlaces.mockReset();
  appleMaps.lookupAppleMapPlace.mockReset();
  appleMaps.renderAppleMapSnapshot.mockReset();
});

describe('TaskLocationField', () => {
  it('saves manual text and renders an Apple Maps preview', async () => {
    appleMaps.lookupAppleMapPlace.mockResolvedValue({
      id: 'london',
      title: 'London',
      subtitle: '',
      address: 'London, UK',
      latitude: 51.5074,
      longitude: -0.1278,
    });
    appleMaps.renderAppleMapSnapshot.mockResolvedValue('file:///tmp/london-map.png');
    const onSave = vi.fn().mockResolvedValue(true);
    render(<TaskLocationField onSave={onSave} value="" />);

    const input = screen.getByLabelText('Location');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '  London, UK  ' } });
    fireEvent.blur(input);

    await waitFor(() => expect(onSave).toHaveBeenCalledWith('London, UK'));
    const image = await screen.findByAltText('Map preview for London, UK');
    expect(image.getAttribute('src')).toBe('file:///tmp/london-map.png');
    expect(appleMaps.lookupAppleMapPlace).toHaveBeenCalledWith('London, UK');
    expect(appleMaps.renderAppleMapSnapshot).toHaveBeenCalledWith(51.5074, -0.1278);

    fireEvent.click(screen.getByTestId('task-location-map'));
    expect(openUrl).toHaveBeenCalledWith('https://maps.apple.com/?q=London%2C%20UK');
  });

  it('shows Apple Maps search suggestions and saves the chosen place', async () => {
    appleMaps.searchAppleMapPlaces.mockResolvedValue([
      {
        id: 'downing',
        title: '10 Downing Street',
        subtitle: 'London, UK',
        address: '10 Downing Street, London SW1A 2AA, UK',
        latitude: 51.5034,
        longitude: -0.1276,
      },
    ]);
    appleMaps.renderAppleMapSnapshot.mockResolvedValue('file:///tmp/downing-map.png');
    const onSave = vi.fn().mockResolvedValue(true);
    render(<TaskLocationField onSave={onSave} value="" />);

    const input = screen.getByLabelText('Location');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '10 Downing' } });

    const suggestion = await screen.findByRole('button', {
      name: '10 Downing Street, London, UK',
    });
    fireEvent.click(suggestion);

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith('10 Downing Street, London SW1A 2AA, UK'),
    );
    expect(appleMaps.searchAppleMapPlaces).toHaveBeenCalledWith('10 Downing');
    const image = await screen.findByAltText(
      'Map preview for 10 Downing Street, London SW1A 2AA, UK',
    );
    expect(image.getAttribute('src')).toBe('file:///tmp/downing-map.png');
    expect(appleMaps.renderAppleMapSnapshot).toHaveBeenCalledWith(51.5034, -0.1276);
  });

  it('offers an Apple Maps fallback when a snapshot is unavailable', async () => {
    appleMaps.lookupAppleMapPlace.mockResolvedValue(null);
    appleMaps.renderAppleMapSnapshot.mockResolvedValue(null);
    render(<TaskLocationField onSave={vi.fn().mockResolvedValue(true)} value="Paris, France" />);

    expect(await screen.findByText('Open in Apple Maps')).toBeDefined();
  });

  it('updates the map preview when the saved location changes', async () => {
    appleMaps.lookupAppleMapPlace.mockImplementation(async (query: string) =>
      query.startsWith('London')
        ? {
            id: 'london',
            title: 'London',
            subtitle: '',
            address: 'London, UK',
            latitude: 51.5074,
            longitude: -0.1278,
          }
        : {
            id: 'paris',
            title: 'Paris',
            subtitle: '',
            address: 'Paris, France',
            latitude: 48.8566,
            longitude: 2.3522,
          },
    );
    appleMaps.renderAppleMapSnapshot.mockImplementation(
      async (latitude: number, longitude: number) => `file:///tmp/map-${latitude}-${longitude}.png`,
    );
    const { rerender } = render(
      <TaskLocationField onSave={vi.fn().mockResolvedValue(true)} value="London, UK" />,
    );

    const london = await screen.findByAltText('Map preview for London, UK');
    expect(london.getAttribute('src')).toBe('file:///tmp/map-51.5074--0.1278.png');

    rerender(<TaskLocationField onSave={vi.fn().mockResolvedValue(true)} value="Paris, France" />);

    const paris = await screen.findByAltText('Map preview for Paris, France');
    expect(paris.getAttribute('src')).toBe('file:///tmp/map-48.8566-2.3522.png');
    expect(appleMaps.lookupAppleMapPlace).toHaveBeenLastCalledWith('Paris, France');
  });
});
