import { DefaultTheme } from 'expo-router';

interface AppColors {
  background: string;
  border: string;
  card: string;
  primary: string;
  foreground: string;
}

// `dark` picks the native header's interface style. Left false in dark mode, iOS draws
// its glass buttons light grey behind light icons.
export function getNavigationTheme(dark: boolean, colors: AppColors) {
  const { background, border, card, primary, foreground: text } = colors;
  return {
    ...DefaultTheme,
    dark,
    colors: {
      ...DefaultTheme.colors,
      background,
      border,
      card,
      notification: primary,
      primary,
      text,
    },
  };
}
