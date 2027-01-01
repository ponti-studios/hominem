import { beforeEach, describe, expect, it, vi } from 'vitest';

import { mockMmkvModule } from '../../mocks/mmkv';

vi.mock('~/services/storage/mmkv', () => mockMmkvModule());

const {
  groupVoices,
  onlyGender,
  parseFavorite,
  parseVoice,
  reconcileWithCatalog,
  selectVoice,
  favoriteKey,
} = await import('~/services/chat/speech-voice');
const { DEFAULT_SPEECH_MODEL, SPEECH_MODELS, speechModelFor, speechVoiceFor } =
  await import('~/services/chat/speech-catalog');
const { storage } = await import('~/services/storage/mmkv');

beforeEach(() => {
  for (const key of [
    'thames_speech-model_model',
    'thames_speech-model-voices_voices',
    'thames_speech-favorites_favorites',
  ]) {
    storage.remove(key);
  }
});

describe('parseVoice', () => {
  it('parses Kokoro voice ids into name, locale and gender', () => {
    expect(parseVoice('af_heart')).toMatchObject({
      name: 'Heart',
      locale: 'en-US',
      localeLabel: 'English (US)',
      gender: 'f',
    });
    expect(parseVoice('bm_george')).toMatchObject({ name: 'George', gender: 'm' });
  });

  it('keeps non-Kokoro ids whole under Voices', () => {
    expect(parseVoice('Kore')).toMatchObject({ id: 'Kore', name: 'Kore', localeLabel: 'Voices' });
  });
});

describe('groupVoices', () => {
  it('puts English first and sorts voices by name within a group', () => {
    const groups = groupVoices(['af_heart', 'bf_emma', 'af_bella', 'Kore'], '', 'af_bella');
    expect(groups[0]?.locale).toBe('en-US');
    expect(groups[0]?.data.map((voice) => voice.name)).toEqual(['Bella', 'Heart']);
    expect(
      groups.find((group) => group.locale === 'en-GB')?.data.map((voice) => voice.name),
    ).toEqual(['Emma']);
  });

  it('filters by query against id, name and locale label', () => {
    const groups = groupVoices(['af_heart', 'bf_emma'], 'heart');
    expect(groups.flatMap((group) => group.data.map((voice) => voice.id))).toEqual(['af_heart']);
  });

  it('onlyGender keeps unknown-gender voices only when no gender is chosen', () => {
    const voices = [parseVoice('af_heart'), parseVoice('zz_unknown')];
    expect(onlyGender(voices, 'f').map((voice) => voice.id)).toEqual(['af_heart']);
    expect(onlyGender(voices, null)).toHaveLength(2);
  });
});

describe('speech catalog lookups', () => {
  it('falls back to the default model and voice', () => {
    expect(speechModelFor('nope')).toBe(DEFAULT_SPEECH_MODEL);
    expect(speechVoiceFor('nope', {})).toBe(DEFAULT_SPEECH_MODEL.defaultVoice);
    expect(speechVoiceFor(DEFAULT_SPEECH_MODEL.id, { [DEFAULT_SPEECH_MODEL.id]: 'af_bella' })).toBe(
      'af_bella',
    );
  });
});

describe('persisted selection', () => {
  it('selectVoice stores the pick per model', async () => {
    await selectVoice(DEFAULT_SPEECH_MODEL.id, 'af_bella');
    const picked: Record<string, string> = JSON.parse(
      storage.getString('thames_speech-model-voices_voices') ?? '{}',
    );
    expect(picked[DEFAULT_SPEECH_MODEL.id]).toBe('af_bella');
    const model: string = JSON.parse(storage.getString('thames_speech-model_model') ?? '""');
    expect(model).toBe(DEFAULT_SPEECH_MODEL.id);
  });

  it('favorite keys round-trip and reject unknown models', () => {
    const key = favoriteKey(DEFAULT_SPEECH_MODEL.id, 'af_heart');
    expect(parseFavorite(key)).toEqual({
      modelId: DEFAULT_SPEECH_MODEL.id,
      voice: 'af_heart',
    });
    expect(parseFavorite('bogus|af_heart')).toBeNull();
    expect(parseFavorite('no-separator')).toBeNull();
  });

  it('reconcileWithCatalog resets picks that left the catalog', async () => {
    await selectVoice(DEFAULT_SPEECH_MODEL.id, 'af_gone');
    await reconcileWithCatalog({
      [DEFAULT_SPEECH_MODEL.id]: ['af_heart', 'af_bella'],
    });
    const picked: Record<string, string> = JSON.parse(
      storage.getString('thames_speech-model-voices_voices') ?? '{}',
    );
    expect(picked[DEFAULT_SPEECH_MODEL.id]).toBe(DEFAULT_SPEECH_MODEL.defaultVoice);
    expect(SPEECH_MODELS.length).toBeGreaterThan(0);
  });
});
