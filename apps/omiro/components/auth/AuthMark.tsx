import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { fontFamilies } from '~/components/theme';

import { useAuthColors } from './palette';

// The hosted login's brand lockup, with Monotone in place of its ink "h": the die-cut sticker, then
// the wordmark. The transparent WebP keeps the sticker's white edge, so it reads as something stuck
// on the paper rather than a boxed logo.
export function AuthMark() {
  const colors = useAuthColors();

  return (
    <View
      accessibilityLabel="Hominem"
      accessibilityRole="header"
      style={styles.row}
      testID="auth-brand"
    >
      <Image
        accessibilityElementsHidden
        contentFit="contain"
        importantForAccessibility="no-hide-descendants"
        source={require('~/assets/images/hominem-mark.webp')}
        style={styles.mark}
      />
      <Text style={[styles.word, { color: colors.text }]}>Hominem</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  // 512 × 459 in the file, so 44 wide lands at 39.
  mark: { height: 40, width: 44 },
  word: { fontFamily: fontFamilies.sans, fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
});
