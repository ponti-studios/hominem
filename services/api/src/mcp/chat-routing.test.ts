import { describe, expect, it } from 'vitest';

import { keywordRoute } from './chat-routing';

describe('keywordRoute places', () => {
  it.each([
    'save Blue Bottle Coffee, 300 Webster St, Oakland',
    'log a visit to Roscioli',
    'create a list called Paris',
    'invite friend@example.com to my place list',
  ])('routes %j to the places capability', (text) => {
    expect(keywordRoute(text).capabilities).toContain('places');
  });
});
