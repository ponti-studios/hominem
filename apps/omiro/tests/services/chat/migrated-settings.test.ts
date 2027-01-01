import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockMmkvModule } from '../../mocks/mmkv';

vi.mock('~/services/storage/mmkv', () => mockMmkvModule());

const { areCuesEnabled, setCuesEnabled } = await import('~/services/voice/cue-settings');
const { getWatchOrbColors, setWatchOrbColors } =
  await import('~/services/watch/watch-orb-settings');
const { setWebSearchEnabled } = await import('~/hooks/use-web-search-setting');
const { storage } = await import('~/services/storage/mmkv');

beforeEach(() => {
  for (const key of [
    'thames_cues_enabled',
    'thames_watch_checking_style',
    'thames_web_search_enabled',
  ]) {
    storage.remove(key);
  }
});

describe('migrated settings (MMKV-backed)', () => {
  it('cues default on and persist off', async () => {
    expect(await areCuesEnabled()).toBe(true);
    await setCuesEnabled(false);
    expect(await areCuesEnabled()).toBe(false);
  });

  it('watch orb colors default to blue and accept rainbow only', async () => {
    expect(await getWatchOrbColors()).toBe('blue');
    await setWatchOrbColors('rainbow');
    expect(await getWatchOrbColors()).toBe('rainbow');
    storage.set('thames_watch_checking_style', JSON.stringify('green'));
    expect(await getWatchOrbColors()).toBe('blue');
  });

  it('web search setting persists through the setter', async () => {
    await setWebSearchEnabled(true);
    expect(storage.getString('thames_web_search_enabled')).toBe('true');
  });
});
