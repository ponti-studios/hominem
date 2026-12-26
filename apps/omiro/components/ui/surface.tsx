import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import { hairline, useAppTheme } from '~/components/theme';
import type { Theme } from '~/components/theme';

interface SurfaceProps extends ViewProps {
  children?: ReactNode;
  radius?: keyof Theme['borderRadii'];
  shadow?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Fills the surface and its border with a theme colour. */
  tone?: keyof Theme['colors'];
  tint?: string;
}

export function Surface({
  children,
  radius = 'lg',
  shadow = true,
  style,
  tone,
  tint,
  ...props
}: SurfaceProps) {
  const theme = useAppTheme();
  const fill = tint ?? (tone ? theme.colors[tone] : undefined);
  return (
    <View
      {...props}
      style={[
        {
          backgroundColor: fill ?? theme.colors.card,
          borderColor: fill ?? theme.colors.border,
          borderCurve: 'continuous',
          borderRadius: theme.borderRadii[radius],
          borderWidth: hairline,
          ...(shadow ? { boxShadow: theme.shadows.float } : null),
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
