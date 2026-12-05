import type { SFSymbol } from 'expo-symbols';
import { Text } from 'react-native';

import { fontFamilies, useAppTheme } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import { PressableScale } from '~/components/ui/pressable-scale';
import { Surface } from '~/components/ui/surface';

interface ComposerTrayChipProps {
  accessibilityLabel: string;
  disabled?: boolean;
  icon: SFSymbol;
  label: string;
  onPress: () => void;
  // The accent tone marks the AI action, matching the send button.
  tone?: 'default' | 'accent';
  testID?: string;
}

// One tray chip: a quiet pill on the composer, 34pt tall like the design.
export function ComposerTrayChip({
  accessibilityLabel,
  disabled = false,
  icon,
  label,
  onPress,
  tone = 'default',
  testID,
}: ComposerTrayChipProps) {
  const { foreground, primary } = useAppTheme().colors;
  const color = tone === 'accent' ? primary : foreground;

  return (
    <PressableScale
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={{ top: 5, bottom: 5 }}
      onPress={onPress}
      testID={testID}
    >
      <Surface
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          gap: 6,
          height: 34,
          paddingHorizontal: 14,
        }}
      >
        <AppIcon name={icon} size={15} tintColor={color} />
        <Text
          numberOfLines={1}
          style={{ color, fontFamily: fontFamilies.sans, fontSize: 14, fontWeight: '500' }}
        >
          {label}
        </Text>
      </Surface>
    </PressableScale>
  );
}
