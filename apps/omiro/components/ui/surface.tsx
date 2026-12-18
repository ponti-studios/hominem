import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import { hairline, useAppTheme } from '~/components/theme';
import type { Theme } from '~/components/theme';

interface SurfaceProps extends ViewProps {
  children?: ReactNode;
  radius?: keyof Theme['borderRadii'];
  shadow?: boolean;
  style?: StyleProp<ViewStyle>;
  tint?: string;
}

export function Surface({
  children,
  radius = 'lg',
  shadow = true,
  style,
  tint,
  ...props
}: SurfaceProps) {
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
          ...(shadow ? { boxShadow: theme.shadows.float } : null),
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
