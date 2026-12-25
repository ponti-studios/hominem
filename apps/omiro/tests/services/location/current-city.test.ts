import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getCurrentCity } from '~/services/location/current-city';

const location = vi.hoisted(() => ({
  Accuracy: { Low: 2 },
  requestForegroundPermissionsAsync: vi.fn(),
  getCurrentPositionAsync: vi.fn(),
  reverseGeocodeAsync: vi.fn(),
}));

vi.mock('expo-location', () => location);

describe('getCurrentCity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: true });
    location.getCurrentPositionAsync.mockResolvedValue({
      coords: { latitude: 51.5, longitude: -0.1 },
    });
    location.reverseGeocodeAsync.mockResolvedValue([
      { city: 'London', region: 'England', country: 'United Kingdom', street: 'Whitehall' },
    ]);
  });

  it('names the city and leaves out the street and coordinates', async () => {
    await expect(getCurrentCity()).resolves.toBe('London, England, United Kingdom');
  });

  it('returns null without reading the position when the user says no', async () => {
    location.requestForegroundPermissionsAsync.mockResolvedValue({ granted: false });
    await expect(getCurrentCity()).resolves.toBeNull();
    expect(location.getCurrentPositionAsync).not.toHaveBeenCalled();
  });
});
