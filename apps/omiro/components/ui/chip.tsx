import type { SFSymbol } from 'expo-symbols';
import { Text, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';

import AppIcon from './icon';
import { PressableScale } from './pressable-scale';

interface ChipProps {
  icon?: SFSymbol;
  label: string;
  onPress?: () => void;
  // 'selected' is the picked option; 'tonal' sits on a card or sheet.
  tone?: 'selected' | 'tonal' | 'outline' | 'card';
  testID?: string;
}

export function Chip({ icon, label, onPress, testID, tone = 'tonal' }: ChipProps) {
  const { secondary, border, card, foreground, primary, primaryForeground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    chip: {
      alignItems: 'center',
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.md,
      flexDirection: 'row',
      gap: 6,
      minHeight: 36,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },
    label: { ...theme.textVariants.chip },
  }));
  const surface =
    tone === 'selected'
      ? { backgroundColor: primary }
      : tone === 'card'
        ? { backgroundColor: card, borderColor: border, borderWidth: 1 }
        : tone === 'outline'
          ? { backgroundColor: 'transparent', borderColor: border, borderWidth: 1 }
          : { backgroundColor: secondary };
  const color = tone === 'selected' ? primaryForeground : foreground;
  const content = (
    <>
      {icon ? <AppIcon name={icon} size={15} tintColor={color} /> : null}
      <Text numberOfLines={1} style={[styles.label, { color }]}>
        {label}
      </Text>
    </>
  );

  if (!onPress) {
    return (
      <View style={[styles.chip, surface]} testID={testID}>
        {content}
      </View>
    );
  }
  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.chip, surface]}
      testID={testID}
    >
      {content}
    </PressableScale>
  );
}
