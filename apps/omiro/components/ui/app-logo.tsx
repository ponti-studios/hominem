import { Image } from 'expo-image';
import type { ImageStyle, StyleProp } from 'react-native';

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
