import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import { hairline, useAppTheme } from '~/components/theme';
import type { Theme } from '~/components/theme';

import { splitLayout, type LayoutProps } from './layout-props';

interface SurfaceProps extends ViewProps, LayoutProps {
  children?: ReactNode;
  radius?: keyof Theme['borderRadii'];
  shadow?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Fills the surface and its border with a theme colour. */
  tone?: keyof Theme['colors'];
  tint?: string;
}

export function Surface(allProps: SurfaceProps) {
  const [layout, { children, radius = 'lg', shadow = true, style, tone, tint, ...props }] =
    splitLayout(allProps);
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
        layout,
        style,
      ]}
    >
      {children}
    </View>
  );
}
