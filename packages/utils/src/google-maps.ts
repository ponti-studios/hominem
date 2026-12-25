export type GooglePlaceSuggestion = {
  placeId: string;
  label: string;
  mainText: string;
  secondaryText: string;
};

export type GooglePlaceLocation = {
  label: string;
  latitude: number;
  longitude: number;
};

type FetchInput = {
  apiKey: string;
  signal?: AbortSignal;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textAt(value: unknown, ...path: string[]): string {
  let current: unknown = value;
  for (const key of path) {
    if (!isRecord(current)) return '';
    current = current[key];
  }
  return typeof current === 'string' ? current : '';
}

/** Google Places Autocomplete (New) predictions for a task location query. */
export async function fetchGooglePlaceSuggestions(
  input: FetchInput & { query: string; sessionToken?: string },
): Promise<GooglePlaceSuggestion[]> {
  const query = input.query.trim();
  if (!input.apiKey || query.length < 3) return [];

  const response = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': input.apiKey,
      'X-Goog-FieldMask':
        'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat.mainText.text,suggestions.placePrediction.structuredFormat.secondaryText.text',
    },
    body: JSON.stringify({
      input: query,
      languageCode: 'en',
      ...(input.sessionToken ? { sessionToken: input.sessionToken } : {}),
    }),
    signal: input.signal,
  });
  if (!response.ok) {
    throw new Error(`Google Places autocomplete failed (${response.status})`);
  }

  const payload: unknown = await response.json();
  const raw = isRecord(payload) && Array.isArray(payload.suggestions) ? payload.suggestions : [];
  const suggestions: GooglePlaceSuggestion[] = [];
  for (const item of raw) {
    if (!isRecord(item) || !isRecord(item.placePrediction)) continue;
    const prediction = item.placePrediction;
    const placeId = textAt(prediction, 'placeId');
    const label = textAt(prediction, 'text', 'text');
    if (!placeId || !label) continue;
    suggestions.push({
      placeId,
      label,
      mainText: textAt(prediction, 'structuredFormat', 'mainText', 'text') || label,
      secondaryText: textAt(prediction, 'structuredFormat', 'secondaryText', 'text'),
    });
  }
  return suggestions;
}

/** Selected place's formatted address and coordinates. */
export async function fetchGooglePlaceDetails(
  input: FetchInput & { placeId: string; sessionToken?: string },
): Promise<GooglePlaceLocation> {
  if (!input.apiKey) throw new Error('Google Maps API key is missing');

  const url = new URL(
    `https://places.googleapis.com/v1/places/${encodeURIComponent(input.placeId)}`,
  );
  url.searchParams.set('languageCode', 'en');
  if (input.sessionToken) url.searchParams.set('sessionToken', input.sessionToken);

  const response = await fetch(url.toString(), {
    headers: {
      'X-Goog-Api-Key': input.apiKey,
      'X-Goog-FieldMask': 'formattedAddress,displayName,location',
    },
    signal: input.signal,
  });
  if (!response.ok) {
    throw new Error(`Google Places details failed (${response.status})`);
  }

  const payload: unknown = await response.json();
  const location = isRecord(payload) && isRecord(payload.location) ? payload.location : null;
  const latitude = location?.latitude;
  const longitude = location?.longitude;
  if (
    typeof latitude !== 'number' ||
    !Number.isFinite(latitude) ||
    typeof longitude !== 'number' ||
    !Number.isFinite(longitude)
  ) {
    throw new Error('Google Places returned no coordinates');
  }
  const label =
    textAt(payload, 'formattedAddress') || textAt(payload, 'displayName', 'text') || input.placeId;
  return { label, latitude, longitude };
}

export function googleMapsEmbedUrl(location: string): string {
  return `https://www.google.com/maps?q=${encodeURIComponent(location.trim())}&output=embed`;
}

export function googleMapsSearchUrl(location: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location.trim())}`;
}

export function googleMapsStaticMapUrl(input: {
  apiKey: string;
  location: string;
  latitude?: number;
  longitude?: number;
  width?: number;
  height?: number;
  zoom?: number;
}): string | null {
  const location = input.location.trim();
  if (!input.apiKey || !location) return null;
  const width = input.width ?? 600;
  const height = input.height ?? 220;
  const zoom = input.zoom ?? 15;
  const hasCoordinates =
    typeof input.latitude === 'number' &&
    Number.isFinite(input.latitude) &&
    typeof input.longitude === 'number' &&
    Number.isFinite(input.longitude);
  const center = hasCoordinates ? `${input.latitude},${input.longitude}` : location;
  const params = new URLSearchParams({
    center,
    zoom: String(zoom),
    size: `${width}x${height}`,
    scale: '2',
    key: input.apiKey,
  });
  if (hasCoordinates) {
    params.set('markers', `color:0x2f5d50|${input.latitude},${input.longitude}`);
  }
  return `https://maps.googleapis.com/maps/api/staticmap?${params.toString()}`;
}
