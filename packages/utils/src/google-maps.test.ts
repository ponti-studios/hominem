import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  fetchGooglePlaceDetails,
  fetchGooglePlaceSuggestions,
  googleMapsEmbedUrl,
  googleMapsSearchUrl,
  googleMapsStaticMapUrl,
} from './google-maps';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('google maps helpers', () => {
  it('parses Places autocomplete predictions and ignores malformed entries', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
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
            { placePrediction: { text: { text: 'Missing id' } } },
            { queryPrediction: { text: { text: 'Query only' } } },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await fetchGooglePlaceSuggestions({
      apiKey: 'test-key',
      query: '10 Downing',
      sessionToken: 'session-1',
    });

    expect(result).toEqual([
      {
        placeId: 'place-1',
        label: '10 Downing Street, London, UK',
        mainText: '10 Downing Street',
        secondaryText: 'London, UK',
      },
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://places.googleapis.com/v1/places:autocomplete',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'X-Goog-Api-Key': 'test-key' }),
        body: expect.stringContaining('"sessionToken":"session-1"'),
      }),
    );
  });

  it('skips short queries and missing keys', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    expect(await fetchGooglePlaceSuggestions({ apiKey: 'key', query: 'ab' })).toEqual([]);
    expect(await fetchGooglePlaceSuggestions({ apiKey: '', query: 'London' })).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reads place details and requires coordinates', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          formattedAddress: '10 Downing Street, London SW1A 2AA, UK',
          location: { latitude: 51.5034, longitude: -0.1276 },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      fetchGooglePlaceDetails({ apiKey: 'key', placeId: 'place-1', sessionToken: 's' }),
    ).resolves.toEqual({
      label: '10 Downing Street, London SW1A 2AA, UK',
      latitude: 51.5034,
      longitude: -0.1276,
    });

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));
    await expect(fetchGooglePlaceDetails({ apiKey: 'key', placeId: 'place-1' })).rejects.toThrow(
      'no coordinates',
    );
  });

  it('builds map embed, search and static preview URLs', () => {
    expect(googleMapsEmbedUrl('London, UK')).toBe(
      'https://www.google.com/maps?q=London%2C%20UK&output=embed',
    );
    expect(googleMapsSearchUrl('London, UK')).toBe(
      'https://www.google.com/maps/search/?api=1&query=London%2C%20UK',
    );
    expect(
      googleMapsStaticMapUrl({
        apiKey: 'key',
        location: 'London',
        latitude: 51.5,
        longitude: -0.12,
      }),
    ).toContain('center=51.5%2C-0.12');
    expect(googleMapsStaticMapUrl({ apiKey: '', location: 'London' })).toBeNull();
    expect(googleMapsStaticMapUrl({ apiKey: 'key', location: '  ' })).toBeNull();
  });
});
