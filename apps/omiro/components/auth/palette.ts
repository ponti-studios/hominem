import { useColorScheme } from 'react-native';

import { AUTH_RADIUS, authPalette } from './palette.generated';

// The auth palette is generated from packages/design-tokens/tokens, the same source the hosted
// login's CSS variables and the native Swift palette come from. Auth screens read this, never the
// app theme, and never a hex value: change the tokens and rebuild.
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

const palette = authPalette satisfies Record<'light' | 'dark', AuthColors>;

export { AUTH_RADIUS };

export function useAuthColors(): AuthColors {
  return useColorScheme() === 'dark' ? palette.dark : palette.light;
}
