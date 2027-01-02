import {
  borderRadii,
  fontFamilies,
  lightColors,
  shadows,
  spacing,
  textVariants,
} from '~/components/theme/tokens';

const theme = { borderRadii, colors: lightColors, shadows, spacing, textVariants };

export const themeModuleMock = {
  hairline: 1,
  fontFamilies,
  hairline: 1,
  useAppTheme: () => theme,
  useStyles: <T>(factory: (current: typeof theme) => T): T => factory(theme),
  withAlpha: (color: string): string => color,
};
