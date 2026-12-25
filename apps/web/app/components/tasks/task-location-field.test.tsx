import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TaskLocationField } from './task-location-field';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('TaskLocationField', () => {
  it('saves manual text and shows a Google Maps preview', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    render(<TaskLocationField onSave={onSave} value="" />);

    const input = screen.getByRole('combobox', { name: 'Location' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '  London, UK  ' } });
    fireEvent.blur(input);

    await waitFor(() => expect(onSave).toHaveBeenCalledWith('London, UK'));
    const preview = await screen.findByTitle('Map preview for London, UK');
    expect(preview.getAttribute('src')).toBe(
      'https://www.google.com/maps?q=London%2C%20UK&output=embed',
    );
    expect(screen.getByRole('link', { name: 'Open in Google Maps' }).getAttribute('href')).toBe(
      'https://www.google.com/maps/search/?api=1&query=London%2C%20UK',
    );
  });

  it('suggests places and saves the chosen formatted address', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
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
    vi.stubGlobal('fetch', fetchMock);

    render(<TaskLocationField apiKey="test-key" onSave={onSave} value="" />);
    const input = screen.getByRole('combobox', { name: 'Location' });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '10 Downing' } });

    const option = await screen.findByRole('option', { name: /10 Downing Street/ });
    fireEvent.click(option);

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith('10 Downing Street, London SW1A 2AA, UK'),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      'https://places.googleapis.com/v1/places:autocomplete',
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-Goog-Api-Key': 'test-key' }),
      }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/places/place-1'),
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-Goog-Api-Key': 'test-key' }),
      }),
    );
  });
});
