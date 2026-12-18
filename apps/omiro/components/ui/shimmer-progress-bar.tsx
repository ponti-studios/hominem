import { ShimmerProgressBar as KitShimmerProgressBar } from '@ponti-studios/ui/native/motion';
import type { StyleProp, ViewStyle } from 'react-native';

import { useAppTheme } from '~/components/theme';

interface ShimmerProgressBarProps {
  progress: number;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
  trackColor?: string;
  fillColor?: string;
}

export function ShimmerProgressBar({ trackColor, fillColor, ...rest }: ShimmerProgressBarProps) {
  const { background, border, primary } = useAppTheme().colors;

  return (
    <KitShimmerProgressBar
      fadeColor={background}
      fillColor={fillColor ?? primary}
      trackColor={trackColor ?? border}
      {...rest}
    />
  );
}
