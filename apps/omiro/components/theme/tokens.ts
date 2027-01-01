import { colorThemes, fontFamilyNames, radii } from '@ponti-studios/ui/tokens';
import type { TextStyle } from 'react-native';

export const fontFamilies = {
  sans: 'Geist',
  mono: 'Geist Mono',
  numeric: fontFamilyNames.numeric,
  serif: 'Fraunces',
  serifMedium: 'Fraunces Medium',
} as const;

/** Shared numeric text style: the designated numeric face with tabular figures. */
export const numericTextStyle: TextStyle = {
  fontFamily: fontFamilies.numeric,
  fontVariant: ['tabular-nums'],
};

function palette(mode: ColorTheme) {
  return {
    background: mode.background,
    card: mode.card,
    cardForeground: mode['text-primary'],
    popover: mode.popover,
    popoverForeground: mode['text-primary'],
    muted: mode.muted,
    secondary: mode.secondary,
    secondaryForeground: mode['text-primary'],
    accent: mode.accent,
    accentForeground: mode['accent-foreground'],
    foreground: mode['text-primary'],
    mutedForeground: mode['text-secondary'],
    tertiary: mode.tertiary,
    primary: mode.primary,
    primaryForeground: mode['primary-foreground'],
    primaryText: mode['text-accent'],
    destructive: mode.destructive,
    destructiveForeground: mode['destructive-foreground'],
    destructiveSubtle: mode['destructive-subtle'],
    destructiveText: mode['text-destructive'],
    success: mode['text-success'],
    warning: mode.warning,
    warningText: mode['text-warning'],
    border: mode['border-default'],
    input: mode['control-border'],
    ring: mode['focus-ring'],
    overlayScrim: mode['overlay-scrim'],
    scrimForeground: colorThemes.light.card,
    chart1: mode['chart-1'],
    chart2: mode['chart-2'],
    chart3: mode['chart-3'],
    chart4: mode['chart-4'],
    chart5: mode['chart-5'],
  };
}

type ColorTheme = (typeof colorThemes)['light'] | (typeof colorThemes)['dark'];

export const lightColors = palette(colorThemes.light);

export const darkColors: typeof lightColors = palette(colorThemes.dark);

export const spacing = {
  none: 0,
  xs: 2,
  sm: 4,
  md: 8,
  lg: 12,
  xl: 16,
  '2xl': 20,
  '3xl': 24,
  '4xl': 32,
  '5xl': 40,
  '6xl': 48,
} as const;

export const borderRadii = {
  sm: radii.lg,
  md: radii.xl,
  lg: radii.xl,
  xl: radii['3xl'],
  '2xl': radii['3xl'],
  pill: radii.full,
} as const;

export const shadows = {
  none: [
    {
      color: 'transparent',
      offsetX: 0,
      offsetY: 0,
      blurRadius: 0,
      spreadDistance: 0,
      inset: false,
    },
  ],
  sm: [
    { color: '#0000001a', offsetX: 0, offsetY: 1, blurRadius: 2, spreadDistance: 0, inset: false },
  ],
  md: [
    { color: '#00000024', offsetX: 0, offsetY: 3, blurRadius: 6, spreadDistance: 0, inset: false },
  ],
  float: [
    { color: '#14121F29', offsetX: 0, offsetY: 8, blurRadius: 24, spreadDistance: 0, inset: false },
  ],
} as const;

const baseTextVariant: TextStyle = {
  fontFamily: fontFamilies.sans,
  fontSize: 17,
  lineHeight: 24,
  fontWeight: '400',
  letterSpacing: 0,
};

export const textVariants = {
  defaults: baseTextVariant,
  display: {
    fontFamily: fontFamilies.sans,
    fontSize: 36,
    lineHeight: 40,
    fontWeight: '600',
    letterSpacing: -1.1,
  },
  balance: {
    ...numericTextStyle,
    fontSize: 40,
    lineHeight: 48,
    fontWeight: '400',
    letterSpacing: 0,
    textAlign: 'center',
  },
  numeric: {
    ...baseTextVariant,
    ...numericTextStyle,
  },
  largeTitle: {
    fontFamily: fontFamilies.sans,
    fontSize: 30,
    lineHeight: 34,
    fontWeight: '600',
    letterSpacing: -0.9,
  },
  title1: {
    fontFamily: fontFamilies.sans,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '600',
    letterSpacing: -0.6,
  },
  title2: {
    fontFamily: fontFamilies.sans,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '600',
    letterSpacing: -0.4,
  },
  headline: {
    fontFamily: fontFamilies.sans,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  body: baseTextVariant,
  callout: {
    fontFamily: fontFamilies.sans,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '400',
    letterSpacing: -0.1,
  },
  subhead: {
    fontFamily: fontFamilies.sans,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '400',
    letterSpacing: 0,
  },
  footnote: {
    fontFamily: fontFamilies.sans,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    letterSpacing: 0,
  },
  caption1: {
    fontFamily: fontFamilies.sans,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    letterSpacing: 0,
  },
  caption2: {
    fontFamily: fontFamilies.sans,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  overline: {
    fontFamily: fontFamilies.mono,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '400',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  cardTitle: {
    fontFamily: fontFamilies.sans,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  label: {
    fontFamily: fontFamilies.sans,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '600',
    letterSpacing: 0,
  },
  chip: {
    fontFamily: fontFamilies.sans,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '600',
    letterSpacing: 0,
  },
  mono: {
    fontFamily: fontFamilies.mono,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    letterSpacing: 0,
  },
} satisfies Record<string, TextStyle>;
