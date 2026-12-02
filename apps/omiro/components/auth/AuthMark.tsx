import { StyleSheet, Text, View } from 'react-native';

import { fontFamilies } from '~/components/theme';

import { useAuthColors } from './palette';

// The hosted login's brand lockup: a serif "h" in an ink tile, then the wordmark. The tile takes the
// page's text colour and the letter the page's ground, so it flips with the scheme.
export function AuthMark() {
  const colors = useAuthColors();

  return (
    <View
      accessibilityLabel="Hominem"
      accessibilityRole="header"
      style={styles.row}
      testID="auth-brand"
    >
      <View style={[styles.tile, { backgroundColor: colors.text }]}>
        <Text style={[styles.letter, { color: colors.background }]}>h</Text>
      </View>
      <Text style={[styles.word, { color: colors.text }]}>Hominem</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tile: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: fontFamilies.serifMedium, fontSize: 22, lineHeight: 28 },
  word: { fontFamily: fontFamilies.sans, fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
});
