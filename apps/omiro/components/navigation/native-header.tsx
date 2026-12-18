import type { Stack } from 'expo-router';
import type { ComponentProps } from 'react';
import { useMemo } from 'react';

import { fontFamilies, useAppTheme } from '~/components/theme';

type StackScreenOptions = NonNullable<ComponentProps<typeof Stack.Screen>['options']>;

export function useNativeHeaderOptions(): StackScreenOptions {
  const { background, foreground } = useAppTheme().colors;
  return useMemo(
    () => ({
      contentStyle: { backgroundColor: background },
      headerLargeTitleShadowVisible: false,
      headerLargeTitleStyle: {
        color: foreground,
        fontFamily: fontFamilies.sans,
        fontWeight: '600',
      },
      headerShadowVisible: false,
      headerStyle: { backgroundColor: background },
      headerTintColor: foreground,
      headerTitleStyle: { color: foreground, fontFamily: fontFamilies.sans, fontWeight: '600' },
      headerTransparent: true,
      scrollEdgeEffects: { top: 'soft' as const },
    }),
    [background, foreground],
  );
}

export const rootScreenOptions = { headerShown: false } satisfies StackScreenOptions;
