import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import { hairline, useAppTheme } from '~/components/theme';
import type { Theme } from '~/components/theme';

interface SurfaceProps extends ViewProps {
  children?: ReactNode;
  radius?: keyof Theme['borderRadii'];
  style?: StyleProp<ViewStyle>;
  // Replaces the card fill (the primary compose button).
  tint?: string;
}

// Chrome that floats over content (composer, header buttons, toasts, popups):
// a solid card with a hairline border and one soft shadow, like web's dock.
export function Surface({ children, radius = 'lg', style, tint, ...props }: SurfaceProps) {
  const theme = useAppTheme();
  return (
    <View
      {...props}
      style={[
        {
          backgroundColor: tint ?? theme.colors.card,
          borderColor: tint ?? theme.colors.border,
          borderCurve: 'continuous',
          borderRadius: theme.borderRadii[radius],
          borderWidth: hairline,
          boxShadow: theme.shadows.float,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
