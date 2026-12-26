import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { useStyles, withAlpha } from '~/components/theme';

import { splitLayout, type LayoutProps } from './layout-props';
import { DISABLED_OPACITY } from './press-feedback';

/** The tint a row in a list takes while touched. Rows highlight; buttons shrink. */
export function useRowHighlight() {
  return useStyles((theme) => ({
    pressed: { backgroundColor: withAlpha(theme.colors.foreground, 0.08) },
  })).pressed;
}

export interface PressableRowProps extends Omit<PressableProps, 'style'>, LayoutProps {
  style?: StyleProp<ViewStyle>;
}

export function PressableRow(allProps: PressableRowProps) {
  const [layout, { disabled, style, ...props }] = splitLayout(allProps);
  const highlight = useRowHighlight();

  return (
    <Pressable
      accessibilityRole="button"
      {...props}
      disabled={disabled}
      style={({ pressed }) => [
        layout,
        style,
        pressed && highlight,
        disabled ? { opacity: DISABLED_OPACITY } : null,
      ]}
    />
  );
}
