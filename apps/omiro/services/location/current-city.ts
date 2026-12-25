import { MAX_LOCATION_LENGTH } from '@hominem/chat';
import * as Location from 'expo-location';

const FIX_TIMEOUT_MS = 10_000;

/** The city the phone is in, or null when the user says no or no fix arrives. Never coordinates. */
export async function getCurrentCity(): Promise<string | null> {
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) {
      return null;
    }
    const position = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), FIX_TIMEOUT_MS)),
    ]);
    if (!position) {
      return null;
    }
    const [address] = await Location.reverseGeocodeAsync(position.coords);
    if (!address) {
      return null;
    }
    const parts = [address.city ?? address.subregion, address.region, address.country].filter(
      (part, index, all): part is string => Boolean(part) && all.indexOf(part) === index,
    );
    return parts.join(', ').slice(0, MAX_LOCATION_LENGTH) || null;
  } catch {
    return null;
  }
}
