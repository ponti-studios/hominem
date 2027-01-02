import OmiroMaps, { type AppleMapPlace, type MapRegion } from '~/modules/omiro-maps';

export type { AppleMapPlace, MapRegion };

export async function searchAppleMapPlaces(query: string): Promise<AppleMapPlace[]> {
  if (query.trim().length < 3) {
    return [];
  }
  try {
    return await OmiroMaps.search(query);
  } catch {
    return [];
  }
}

/** Rejects when Apple cannot be reached, so the caller can tell a failure from no matches. */
export async function searchPlacesNear(query: string, region: MapRegion) {
  return OmiroMaps.searchNear(query, region);
}

export async function lookupAppleMapPlace(query: string): Promise<AppleMapPlace | null> {
  if (!query.trim()) {
    return null;
  }
  try {
    return await OmiroMaps.lookup(query);
  } catch {
    return null;
  }
}

export async function renderAppleMapSnapshot(
  latitude: number,
  longitude: number,
  width = 320,
  height = 140,
): Promise<string | null> {
  try {
    return await OmiroMaps.snapshot(latitude, longitude, width, height);
  } catch {
    return null;
  }
}

export function appleMapsSearchUrl(location: string): string {
  return `https://maps.apple.com/?q=${encodeURIComponent(location.trim())}`;
}
