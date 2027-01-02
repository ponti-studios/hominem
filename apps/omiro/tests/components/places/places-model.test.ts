import { describe, expect, it } from 'vitest';

import { formatDistance, splitNames, toDayInput } from '~/components/places/places-format';
import {
  categoryLabel,
  findSaved,
  fromApple,
  fromSaved,
  matchesQuery,
  metersBetween,
} from '~/components/places/places-model';

import { boroughMarket } from '../../fixtures/places';

const applePlace = {
  address: '8 Southwark St, London',
  category: 'MKPOICategoryFoodMarket',
  id: 'I63802885C8189B2B',
  latitude: 51.50552,
  longitude: -0.09098,
  subtitle: '',
  title: 'Borough Market',
};

describe('places model', () => {
  it('reads Apple and saved categories the same way', () => {
    expect(categoryLabel('MKPOICategoryFoodMarket')).toBe('Food market');
    expect(categoryLabel('food_market')).toBe('Food market');
    expect(categoryLabel(null)).toBeNull();
  });

  it('saves an Apple place under an id the web will not take for a Google one', () => {
    expect(fromApple(applePlace).saveInput).toMatchObject({
      googleMapsId: 'manual-apple-I63802885C8189B2B',
      name: 'Borough Market',
      types: ['food_market'],
    });
  });

  it('recognises a saved place Apple found, but not its namesake elsewhere', () => {
    const saved = [fromSaved(boroughMarket)];
    expect(findSaved(fromApple(applePlace), saved)?.savedId).toBe(boroughMarket.id);
    expect(findSaved(fromApple({ ...applePlace, latitude: 51.6 }), saved)).toBeUndefined();
    expect(findSaved(fromApple({ ...applePlace, title: 'Market Hall' }), saved)).toBeUndefined();
  });

  it('matches every word across name, address and category', () => {
    const place = fromSaved(boroughMarket);
    expect(matchesQuery(place, 'market southwark')).toBe(true);
    expect(matchesQuery(place, 'food')).toBe(true);
    expect(matchesQuery(place, 'market paris')).toBe(false);
  });

  it('measures and formats distance in the local units', () => {
    const paris = { latitude: 48.8566, longitude: 2.3522 };
    const london = { latitude: 51.5074, longitude: -0.1278 };
    expect(metersBetween(london, paris) / 1000).toBeCloseTo(343.6, 0);
    expect(formatDistance(343, true)).toBe('340 m');
    expect(formatDistance(1240, true)).toBe('1.2 km');
    expect(formatDistance(343_600, true)).toBe('344 km');
    expect(formatDistance(100, false)).toBe('330 ft');
    expect(formatDistance(1609.344, false)).toBe('1.0 mi');
  });

  it('sends the local day, even late in the evening', () => {
    expect(toDayInput(new Date(2026, 4, 9, 23, 59))).toBe('2026-05-09');
  });

  it('reads names separated by commas', () => {
    expect(splitNames(' Ana, Ben,, Ana ')).toEqual(['Ana', 'Ben']);
    expect(splitNames('')).toEqual([]);
  });
});
