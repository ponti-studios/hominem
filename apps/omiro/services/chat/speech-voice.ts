import * as z from 'zod';

import { createSavedValue } from '~/services/storage/saved-value';

import {
  DEFAULT_SPEECH_MODEL,
  DEFAULT_VOICE,
  SPEECH_MODELS,
  speechModelFor as modelFor,
  speechVoiceFor as voiceFor,
  type SpeechModel,
} from './speech-catalog';
import { genderOf, type Gender } from './voice-gender';
// Thames `swallow` (services/track) has no omiro equivalent; local catch-to-void below.
const swallow =
  (label: string) =>
  (error: unknown): void => {
    void label;
    void error;
  };

export { SPEECH_MODELS, type SpeechModel };

// MARK: Voice names

const languageNames: Record<string, string> = {
  cs: 'Czech',
  da: 'Danish',
  de: 'German',
  en: 'English',
  es: 'Spanish',
  fi: 'Finnish',
  fr: 'French',
  hi: 'Hindi',
  hu: 'Hungarian',
  id: 'Indonesian',
  ja: 'Japanese',
  it: 'Italian',
  ko: 'Korean',
  nb: 'Norwegian',
  nl: 'Dutch',
  pl: 'Polish',
  pt: 'Portuguese',
  ro: 'Romanian',
  ru: 'Russian',
  sv: 'Swedish',
  th: 'Thai',
  tr: 'Turkish',
  vi: 'Vietnamese',
  zh: 'Chinese',
};
const regionNames: Record<string, string> = {
  GB: 'UK',
  US: 'US',
  AU: 'Australia',
  IN: 'India',
  MX: 'Mexico',
  ES: 'Spain',
  BR: 'Brazil',
  PT: 'Portugal',
  CN: 'China',
  DE: 'Germany',
  FR: 'France',
  IT: 'Italy',
};

export type ParsedVoice = {
  id: string;
  name: string;
  locale: string;
  localeLabel: string;
  gender: Gender | null;
};

// Kokoro voices are "af_heart": the first letter is the language, the second is female or male.
const kokoroLocales: Record<string, string> = {
  a: 'en-US',
  b: 'en-GB',
  e: 'es-ES',
  f: 'fr-FR',
  h: 'hi-IN',
  i: 'it-IT',
  j: 'ja-JP',
  p: 'pt-BR',
  z: 'zh-CN',
};

const capitalized = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/**
 * "bf_emma" becomes {name: "Emma", locale: "en-GB", gender: "f"}. A name on its own is just itself.
 */
export function parseVoice(id: string): ParsedVoice {
  const kokoro = /^([abefhijpz])([fm])_(.+)$/.exec(id);
  if (!kokoro) {
    return { id, name: id, locale: 'other', localeLabel: 'Voices', gender: genderOf(id, id) };
  }
  const [language, region] = (kokoroLocales[kokoro[1]] ?? 'en-US').split('-');
  const name = capitalized(kokoro[3]);
  const languageLabel = languageNames[language] ?? language;
  // Regions are shown only for English and Portuguese/Spanish, where they change the voice.
  const showRegion = ['en', 'es', 'pt'].includes(language);
  return {
    id,
    name,
    locale: `${language}-${region}`,
    localeLabel: showRegion ? `${languageLabel} (${regionNames[region] ?? region})` : languageLabel,
    gender: genderOf(id, name),
  };
}

/** Keeps the voices of one gender. A voice with no known gender shows only when no gender is chosen. */
export const onlyGender = (voices: ParsedVoice[], gender: Gender | null) =>
  gender ? voices.filter((voice) => voice.gender === gender) : voices;

export type VoiceGroup = { title: string; locale: string; data: ParsedVoice[] };

/**
 * Groups voices by language and region. English comes first, with the user's
 * current locale at the very top; the rest follow alphabetically.
 */
export function groupVoices(
  ids: string[],
  query = '',
  selected: string = DEFAULT_VOICE,
): VoiceGroup[] {
  const needle = query.trim().toLowerCase();
  const groups = new Map<string, VoiceGroup>();
  for (const voice of ids.map(parseVoice)) {
    if (
      needle &&
      !`${voice.name} ${voice.localeLabel} ${voice.locale}`.toLowerCase().includes(needle)
    ) {
      continue;
    }
    const group = groups.get(voice.locale) ?? {
      title: voice.localeLabel,
      locale: voice.locale,
      data: [],
    };
    group.data.push(voice);
    groups.set(voice.locale, group);
  }
  const selectedLocale = parseVoice(selected).locale;
  const rank = (group: VoiceGroup) => {
    if (group.locale === selectedLocale) {
      return 0;
    }
    return group.locale.startsWith('en-') ? 1 : 2;
  };
  return [...groups.values()]
    .map((group) => ({
      ...group,
      data: [...group.data].sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title));
}

// MARK: Selected model and voice (persisted, observable)

const SPEECH_MODEL_IDS: [string, ...string[]] = [
  DEFAULT_SPEECH_MODEL.id,
  ...SPEECH_MODELS.filter((item) => item.id !== DEFAULT_SPEECH_MODEL.id).map((item) => item.id),
];
const model = createSavedValue({
  key: 'thames_speech-model_model',
  schema: z.enum(SPEECH_MODEL_IDS),
  fallback: DEFAULT_SPEECH_MODEL.id,
});
// Each model has its own voices, so the choice is kept per model.
const voicesByModel = createSavedValue<Record<string, string>>({
  key: 'thames_speech-model-voices_voices',
  schema: z.record(z.string(), z.string().min(1)),
  fallback: {},
});

export { modelFor };

export const useSpeechModel = (): SpeechModel => modelFor(model.use());
// Saving takes a moment, so taps in quick succession could finish out of order and the older one
// would win. Changes to the model, the voices and the favorites each run after the one before.
const inOrder = (() => {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(work: () => Promise<T>): Promise<T> => {
    const next = last.then(work, work);
    last = next.catch(swallow('speechVoice.1'));
    return next;
  };
})();

export const setSpeechModel = (id: string) => inOrder(() => model.set(id));
export function useSelectedVoice(): string {
  const id = model.use();
  const picked = voicesByModel.use();
  return voiceFor(id, picked);
}
/** Picks `voice` for `modelId` and switches to that model. */
export const selectVoice = (modelId: string, voice: string) =>
  inOrder(async () => {
    const picked = await voicesByModel.get();
    await voicesByModel.set({ ...picked, [modelId]: voice });
    await model.set(modelId);
  });
// MARK: Favorites (across every model)

const favorites = createSavedValue<string[]>({
  key: 'thames_speech-favorites_favorites',
  schema: z.array(z.string().min(1)),
  fallback: [],
});
/** A favorite is a voice on a model; "Heart" on Kokoro and on another model are different voices. */
export const favoriteKey = (modelId: string, voice: string) => `${modelId}|${voice}`;
export function parseFavorite(key: string): { modelId: string; voice: string } | null {
  const [modelId, ...rest] = key.split('|');
  const voice = rest.join('|');
  return SPEECH_MODELS.some((item) => item.id === modelId) && voice ? { modelId, voice } : null;
}
export const useFavorites = favorites.use;

/**
 * Brings what is saved in line with the voices that shipped with the app (`catalog`: the voice ids
 * of each model). A chosen voice that is not in its model's list goes back to that model's default,
 * and a favorite that is not in its model's list is dropped, so after an update nothing points at a
 * voice that has no sample. A model with no voices in `catalog` is left alone.
 */
export const reconcileWithCatalog = (catalog: Record<string, string[]>) =>
  inOrder(async () => {
    const [picked, saved] = await Promise.all([voicesByModel.get(), favorites.get()]);
    const chosen = { ...picked };
    for (const item of SPEECH_MODELS) {
      const voices = catalog[item.id];
      if (!voices || voices.length === 0) {
        continue;
      }
      if (!voices.includes(voiceFor(item.id, picked))) {
        chosen[item.id] = item.defaultVoice;
      }
    }
    if (JSON.stringify(chosen) !== JSON.stringify(picked)) {
      await voicesByModel.set(chosen);
    }
    const kept = saved.filter((key) => {
      const parsed = parseFavorite(key);
      const voices = parsed && catalog[parsed.modelId];
      return Boolean(parsed) && (!voices || voices.length === 0 || voices.includes(parsed!.voice));
    });
    if (kept.length !== saved.length) {
      await favorites.set(kept);
    }
  });
export const toggleFavorite = (modelId: string, voice: string) =>
  inOrder(async () => {
    const key = favoriteKey(modelId, voice);
    const current = await favorites.get();
    await favorites.set(
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );
  });
