import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, SectionList, Text, View } from 'react-native';

import {
  SPEECH_MODELS,
  favoriteKey,
  groupVoices,
  modelFor,
  onlyGender,
  parseFavorite,
  parseVoice,
  reconcileWithCatalog,
  selectVoice,
  setSpeechModel,
  toggleFavorite,
  useFavorites,
  useSelectedVoice,
  useSpeechModel,
  type ParsedVoice,
} from '../../domain/speechVoice';
import { NativeAudio } from '../../platform/NativeAudio';
import { bundledVoices, voiceSamplePath } from '../../platform/NativeConversation';
import { swallow } from '../../services/track';
import { GENDER_NAME, GENDER_SYMBOL, type Gender } from '../../settings/voiceGender';
import { CheckIcon, StarIcon } from '../primitives/icons';
import { useThamesTheme } from '../primitives/theme';
import { useStyles } from '../primitives/useStyles';
import { Entry, GENDERS, Section, describe, makeStyles } from './voicePickerStyles';
import { PreviewGlyph } from './VoicePreviewGlyph';

/**
 * Browse the voices of each speech model, or press the star to see your favorites from every model
 * together. Tapping a row picks it for new replies (and its model); the star keeps it as a favorite;
 * the play button speaks a short sample. The voice list is read live and cached.
 */
export function VoicePicker({
  visible,
  onClose,
  canPreview,
}: {
  visible: boolean;
  onClose: () => void;
  canPreview: boolean;
}) {
  const { colors } = useThamesTheme();
  const styles = useStyles(makeStyles);
  const model = useSpeechModel();
  const selected = useSelectedVoice();
  const favorites = useFavorites();
  const [showFavorites, setShowFavorites] = useState(false);
  const [gender, setGender] = useState<Gender | null>(null);
  const [voices, setVoices] = useState<string[]>([selected]);
  const [language, setLanguage] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const stopPreview = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    setPreviewing(null);
    NativeAudio.stopPlayback().catch(swallow('VoicePicker.1'));
  }, []);

  useEffect(() => {
    if (!visible) {
      stopPreview();
      return undefined;
    }
    const controller = new AbortController();
    setLanguage(parseVoice(selected).locale);
    setPreviewError(null);
    // The voices are the ones that shipped with the app, each with its own sample.
    Promise.all(SPEECH_MODELS.map(async (item) => [item.id, await bundledVoices(item.id)] as const))
      .then(async (entries) => {
        // An old choice or favorite that is not in the catalog is put right before the list shows.
        const catalog = Object.fromEntries(entries);
        await reconcileWithCatalog(catalog);
        if (controller.signal.aborted) return;
        const found = catalog[model.id] ?? [];
        setVoices(found.length > 0 ? found : [model.defaultVoice]);
      })
      .catch(swallow('VoicePicker.2'));
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.id, stopPreview, visible]);

  const inGender = useMemo(
    () => onlyGender(voices.map(parseVoice), gender).map((voice) => voice.id),
    [gender, voices],
  );
  const languages = useMemo(() => groupVoices(inGender, '', selected), [inGender, selected]);
  // A model whose voices have no language (Gemini) is grouped by gender instead.
  const byGender = languages.length === 1 && languages[0].locale === 'other';
  const shownLanguage = languages.some((group) => group.locale === language) ? language : null;

  const browseSections = useMemo((): Section[] => {
    const entry = (voice: ParsedVoice): Entry => ({
      ...voice,
      modelId: model.id,
      label: describe(voice),
    });
    if (byGender) {
      const all = languages[0].data;
      return [
        { title: GENDER_SYMBOL.f, data: all.filter((voice) => voice.gender === 'f') },
        { title: GENDER_SYMBOL.m, data: all.filter((voice) => voice.gender === 'm') },
        { title: 'Not labelled', data: all.filter((voice) => !voice.gender) },
      ]
        .filter((section) => section.data.length > 0)
        .map((section) => ({ ...section, data: section.data.map(entry) }));
    }
    const groups = shownLanguage
      ? languages.filter((group) => group.locale === shownLanguage)
      : languages;
    return groups.map((group) => ({ title: group.title, data: group.data.map(entry) }));
  }, [byGender, languages, model.id, shownLanguage]);

  const favoriteEntries = useMemo((): Entry[] => {
    const found: Entry[] = [];
    for (const key of favorites) {
      const parsed = parseFavorite(key);
      if (!parsed) continue;
      const voice = parseVoice(parsed.voice);
      if (gender && voice.gender !== gender) continue;
      found.push({
        ...voice,
        modelId: parsed.modelId,
        label: describe(voice, modelFor(parsed.modelId).name),
      });
    }
    return found;
  }, [favorites, gender]);

  const noFavorites = favorites.length === 0;
  const filteredOut = gender ? `No ${GENDER_NAME[gender].toLowerCase()} favorites` : 'No favorites';
  const emptyTitle = noFavorites ? 'No favorites yet' : filteredOut;
  // An empty section would hide the list's empty message, so only sections with voices are passed on.
  const sections = (showFavorites ? [{ title: '', data: favoriteEntries }] : browseSections).filter(
    (section) => section.data.length > 0,
  );
  const noMatch = gender ? `No ${GENDER_NAME[gender].toLowerCase()} voices` : 'No voices';

  const preview = async (voice: Entry) => {
    const key = favoriteKey(voice.modelId, voice.id);
    if (previewing === key) {
      stopPreview();
      return;
    }
    stopPreview();
    const controller = new AbortController();
    abort.current = controller;
    setPreviewing(key);
    setPreviewError(null);
    try {
      const path = await voiceSamplePath(voice.modelId, voice.id);
      if (controller.signal.aborted) return;
      await NativeAudio.playAudio(path);
    } catch (error) {
      if (!controller.signal.aborted)
        setPreviewError(
          `Couldn’t play a sample: ${error instanceof Error ? error.message : String(error)}`.slice(
            0,
            160,
          ),
        );
    } finally {
      if (abort.current === controller) {
        abort.current = null;
        setPreviewing(null);
      }
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.screen}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>
            Voice
          </Text>
        </View>

        <View style={styles.modelRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Favorite voices"
            accessibilityState={{ selected: showFavorites }}
            onPress={() => {
              stopPreview();
              setShowFavorites((current) => !current);
            }}
            style={[styles.favoritesButton, showFavorites && styles.favoritesButtonActive]}
          >
            <StarIcon
              size={20}
              filled
              color={showFavorites ? colors['primary-foreground'] : colors.warning}
            />
          </Pressable>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.modelScroll}
            contentContainerStyle={styles.chipRow}
          >
            {SPEECH_MODELS.map((item) => {
              const active = !showFavorites && item.id === model.id;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="tab"
                  accessibilityLabel={`${item.name}, ${item.price}`}
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    stopPreview();
                    setShowFavorites(false);
                    if (item.id !== model.id) setSpeechModel(item.id);
                  }}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {item.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View style={styles.filterRow}>
          <View accessibilityRole="tablist" style={styles.genders}>
            {GENDERS.map((item) => {
              const active = item.value === gender;
              return (
                <Pressable
                  key={item.symbol}
                  accessibilityRole="tab"
                  accessibilityLabel={item.label}
                  accessibilityState={{ selected: active }}
                  onPress={() => setGender(item.value)}
                  style={[styles.gender, active && styles.genderActive]}
                >
                  <Text style={[styles.genderText, active && styles.genderTextActive]}>
                    {item.symbol}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {!showFavorites && !byGender && (
            <View accessibilityRole="tablist" style={styles.languages}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.languageRow}
              >
                {[
                  { locale: null as string | null, title: 'All languages', count: inGender.length },
                  ...languages.map((g) => ({
                    locale: g.locale as string | null,
                    title: g.title,
                    count: g.data.length,
                  })),
                ].map((chip) => {
                  const active = chip.locale === shownLanguage;
                  return (
                    <Pressable
                      key={chip.locale ?? 'all'}
                      accessibilityRole="tab"
                      accessibilityLabel={`${chip.title}, ${chip.count} voices`}
                      accessibilityState={{ selected: active }}
                      onPress={() => setLanguage(chip.locale)}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {chip.title} · {chip.count}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}
        </View>

        {previewError && (
          <Text accessibilityLiveRegion="polite" style={styles.notice}>
            {previewError}
          </Text>
        )}

        <SectionList
          sections={sections}
          keyExtractor={(item) => favoriteKey(item.modelId, item.id)}
          stickySectionHeadersEnabled={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          initialNumToRender={16}
          ListEmptyComponent={
            showFavorites ? (
              <View style={styles.emptyBox}>
                <StarIcon size={44} color={colors.tertiary} />
                <Text style={styles.emptyTitle}>{emptyTitle}</Text>
                {noFavorites && (
                  <Text style={styles.emptyHint}>Tap ☆ on a voice to keep it here</Text>
                )}
              </View>
            ) : (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyHint}>{noMatch}</Text>
              </View>
            )
          }
          ListFooterComponent={
            <Text style={styles.footer}>
              {showFavorites
                ? 'Tap a favorite to switch voice and model'
                : 'New replies use the model and voice you pick.'}
            </Text>
          }
          renderSectionHeader={({ section }) =>
            section.title ? <Text style={styles.sectionHeader}>{section.title}</Text> : null
          }
          renderItem={({ item }) => {
            const key = favoriteKey(item.modelId, item.id);
            const isSelected = item.modelId === model.id && item.id === selected;
            const isFavorite = favorites.includes(key);
            const isPreviewing = previewing === key;
            return (
              <View style={styles.voiceRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.name}, ${item.gender ? GENDER_NAME[item.gender] : ''} ${item.localeLabel}`}
                  accessibilityState={{ selected: isSelected }}
                  accessibilityHint="Uses this voice for new replies."
                  onPress={() => {
                    selectVoice(item.modelId, item.id);
                  }}
                  style={({ pressed }) => [styles.voiceMain, pressed && styles.pressed]}
                >
                  <View style={styles.check}>
                    {isSelected && <CheckIcon size={20} color={colors['text-accent']} />}
                  </View>
                  <View style={styles.voiceBody}>
                    <Text style={[styles.voiceName, isSelected && styles.voiceNameSelected]}>
                      {item.name}
                    </Text>
                    {item.label !== '' && <Text style={styles.voiceLocale}>{item.label}</Text>}
                  </View>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    isFavorite
                      ? `Remove ${item.name} from favorites`
                      : `Add ${item.name} to favorites`
                  }
                  accessibilityState={{ selected: isFavorite }}
                  onPress={() => {
                    toggleFavorite(item.modelId, item.id);
                  }}
                  hitSlop={4}
                  style={styles.star}
                >
                  <StarIcon
                    size={22}
                    filled={isFavorite}
                    color={isFavorite ? colors.warning : colors.tertiary}
                  />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    isPreviewing ? `Stop sample of ${item.name}` : `Play a sample of ${item.name}`
                  }
                  accessibilityState={{ disabled: !canPreview }}
                  disabled={!canPreview && !isPreviewing}
                  onPress={() => {
                    preview(item);
                  }}
                  hitSlop={4}
                  style={({ pressed }) => [
                    styles.play,
                    pressed && styles.playPressed,
                    !canPreview && !isPreviewing && styles.playDisabled,
                  ]}
                >
                  <PreviewGlyph previewing={isPreviewing} color={colors['text-accent']} />
                </Pressable>
              </View>
            );
          }}
        />
      </View>
    </Modal>
  );
}
