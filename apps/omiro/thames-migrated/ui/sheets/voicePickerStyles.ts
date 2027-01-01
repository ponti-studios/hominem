import { type ParsedVoice } from '../../domain/speechVoice';
import { ALL_SYMBOL, GENDER_SYMBOL, type Gender } from '../../settings/voiceGender';
import { fonts, type ThamesTheme } from '../primitives/theme';

export const makeStyles = ({ colors }: ThamesTheme) =>
  ({
    screen: { flex: 1, backgroundColor: colors.background },
    header: {
      paddingHorizontal: 24,
      paddingTop: 22,
      paddingBottom: 8,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    title: {
      color: colors['text-primary'],
      fontFamily: fonts.serif,
      fontSize: 28,
      fontWeight: '600',
      letterSpacing: -0.3,
    },
    modelRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 24, gap: 8 },
    favoritesButton: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors['border-default'],
      backgroundColor: colors.card,
    },
    favoritesButtonActive: { borderColor: colors.primary, backgroundColor: colors.primary },
    modelScroll: { flex: 1 },
    chipRow: { paddingRight: 24, gap: 8 },
    languages: { flex: 1 },
    languageRow: { paddingRight: 24, gap: 8 },
    chip: {
      minHeight: 40,
      paddingHorizontal: 14,
      justifyContent: 'center',
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors['border-default'],
      backgroundColor: colors.card,
    },
    chipActive: { borderColor: colors.primary, backgroundColor: colors.primary },
    chipText: { color: colors['text-primary'], fontSize: 14, fontWeight: '600' },
    chipTextActive: { color: colors['primary-foreground'] },
    filterRow: {
      marginTop: 12,
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: 24,
      gap: 8,
    },
    genders: {
      width: 126,
      height: 40,
      flexDirection: 'row',
      padding: 1,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors['border-default'],
      backgroundColor: colors.card,
    },
    gender: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 19 },
    genderActive: { backgroundColor: colors.primary },
    genderText: { color: colors['text-secondary'], fontSize: 17, fontWeight: '600' },
    genderTextActive: { color: colors['primary-foreground'] },
    notice: {
      marginHorizontal: 24,
      marginTop: 10,
      color: colors['text-destructive'],
      fontSize: 13,
      lineHeight: 18,
    },
    list: { paddingHorizontal: 24, paddingBottom: 40 },
    emptyBox: { marginTop: 110, alignItems: 'center', gap: 6 },
    emptyTitle: { color: colors['text-primary'], fontSize: 17, fontWeight: '600', marginTop: 8 },
    emptyHint: { color: colors.tertiary, fontSize: 13.5 },
    footer: { marginTop: 22, color: colors.tertiary, fontSize: 12.5, lineHeight: 18 },
    sectionHeader: {
      marginTop: 22,
      marginBottom: 2,
      color: colors.tertiary,
      fontSize: 11,
      fontWeight: '600',
      letterSpacing: 1.1,
      textTransform: 'uppercase',
    },
    voiceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      borderBottomWidth: 1,
      borderBottomColor: colors['border-default'],
    },
    voiceMain: { flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10 },
    pressed: { opacity: 0.7 },
    check: { width: 22 },
    voiceBody: { flex: 1 },
    voiceName: { color: colors['text-primary'], fontSize: 16, fontWeight: '600' },
    voiceNameSelected: { color: colors['text-accent'] },
    voiceLocale: { color: colors.tertiary, fontSize: 12.5, marginTop: 1 },
    star: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
    play: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.card,
    },
    playPressed: { backgroundColor: colors.secondary },
    playDisabled: { opacity: 0.4 },
  }) as const;

export type Entry = ParsedVoice & { modelId: string; label: string };

export type Section = { title: string; data: Entry[] };

export const GENDERS: { value: Gender | null; symbol: string; label: string }[] = [
  { value: null, symbol: ALL_SYMBOL, label: 'All voices' },
  { value: 'f', symbol: GENDER_SYMBOL.f, label: 'Female voices' },
  { value: 'm', symbol: GENDER_SYMBOL.m, label: 'Male voices' },
];

/** The line under a voice's name: its gender symbol, then what else tells it apart. */
export const describe = (voice: ParsedVoice, extra?: string) =>
  [
    extra,
    [voice.gender && GENDER_SYMBOL[voice.gender], voice.locale === 'other' ? '' : voice.localeLabel]
      .filter(Boolean)
      .join(' '),
  ]
    .filter(Boolean)
    .join(' · ');
