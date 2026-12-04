import { colorThemes, radii } from '@ponti-studios/ui/tokens';
import { useColorScheme } from 'react-native';

// The auth palette is @ponti-studios/ui's identity, read through the roles the
// sign-in screen needs. Auth screens read this, never the app theme, and never a
// hex value: a colour change is a ui release.
export interface AuthColors {
  background: string;
  card: string;
  panel: string;
  text: string;
  muted: string;
  primary: string;
  primaryText: string;
  border: string;
  danger: string;
  dangerBackground: string;
}

function authColors(theme: (typeof colorThemes)['light']): AuthColors {
  return {
    background: theme.background,
    card: theme.card,
    panel: theme.secondary,
    text: theme['text-primary'],
    muted: theme['text-secondary'],
    primary: theme.primary,
    primaryText: theme['primary-foreground'],
    border: theme['control-border'],
    danger: theme['text-destructive'],
    dangerBackground: theme['destructive-subtle'],
  };
}

const palette = {
  light: authColors(colorThemes.light),
  dark: authColors(colorThemes.dark),
};

export const AUTH_RADIUS = radii.xl;

export function useAuthColors(): AuthColors {
  return useColorScheme() === 'dark' ? palette.dark : palette.light;
}
