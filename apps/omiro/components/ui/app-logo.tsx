import { Image } from 'expo-image';
import type { ImageStyle, StyleProp } from 'react-native';

// The logo is 638 x 513. omiro-logo.png is 72 wide; the @2x and @3x files beside it are picked by
// screen density, so every size up to 72pt stays sharp.
const ASPECT = 513 / 638;

export function AppLogo({ style, width = 72 }: { style?: StyleProp<ImageStyle>; width?: number }) {
  return (
    <Image
      accessibilityIgnoresInvertColors
      contentFit="contain"
      source={require('~/assets/logo/omiro-logo.png')}
      style={[{ height: width * ASPECT, width }, style]}
    />
  );
}
