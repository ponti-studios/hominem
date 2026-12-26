import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { useStyles, withAlpha } from '~/components/theme';

import { DISABLED_OPACITY } from './press-feedback';

/** The tint a row in a list takes while touched. Rows highlight; buttons shrink. */
export function useRowHighlight() {
  return useStyles((theme) => ({
    pressed: { backgroundColor: withAlpha(theme.colors.foreground, 0.08) },
  })).pressed;
}

export interface PressableRowProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
}

export function PressableRow({ disabled, style, ...props }: PressableRowProps) {
  const highlight = useRowHighlight();

  return (
    <Pressable
      accessibilityRole="button"
      {...props}
      disabled={disabled}
      style={({ pressed }) => [
        style,
        pressed && highlight,
        disabled ? { opacity: DISABLED_OPACITY } : null,
      ]}
    />
  );
}
