import { useColorScheme } from 'react-native';

// The hosted login's palette, copied from services/api/src/routes/login/app/styles.css. Omiro's
// sign-in is the same door as the web login, so it wears the login's warm paper and forest green
// rather than the app's lavender. Auth screens read this, never the app theme.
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

const authPalette: Record<'light' | 'dark', AuthColors> = {
  light: {
    background: '#F6F3EC',
    card: '#FFFFFF',
    panel: '#EBE6DA',
    text: '#1B1A17',
    muted: '#5E594F',
    primary: '#2F5D50',
    primaryText: '#FFFFFF',
    border: '#B9B2A3',
    danger: '#8A2B22',
    dangerBackground: '#F6DDD9',
  },
  dark: {
    background: '#141310',
    card: '#1C1A16',
    // A step lighter than the card, so the idle button still reads as a chip on a dark field.
    panel: '#2A2620',
    text: '#EDEAE2',
    muted: '#A9A396',
    primary: '#8FC1AE',
    primaryText: '#0F1A16',
    border: '#4A453B',
    danger: '#FFB3AA',
    dangerBackground: '#2E1B18',
  },
};

export function useAuthColors(): AuthColors {
  return useColorScheme() === 'dark' ? authPalette.dark : authPalette.light;
}
