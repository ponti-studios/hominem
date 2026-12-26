import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { pressScale, spring } from '~/components/theme/motion';
import { useReducedMotion } from '~/hooks/use-reduced-motion';

import { splitLayout, type LayoutProps } from './layout-props';
import { DISABLED_OPACITY } from './press-feedback';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const REDUCED_MOTION_PRESSED_OPACITY = 0.7;

export interface PressableScaleProps
  extends Omit<PressableProps, 'children' | 'style'>, LayoutProps {
  children?: ReactNode;
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function PressableScale(allProps: PressableScaleProps) {
  const [
    layout,
    { children, disabled, haptic = false, onPress, onPressIn, onPressOut, style, ...props },
  ] = splitLayout(allProps);
  const reducedMotion = useReducedMotion();
  const pressed = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() =>
    reducedMotion
      ? { opacity: 1 - pressed.value * (1 - REDUCED_MOTION_PRESSED_OPACITY) }
      : { transform: [{ scale: 1 - pressed.value * (1 - pressScale) }] },
  );

  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...props}
      disabled={disabled}
      onPress={(event) => {
        if (haptic) {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
        onPress?.(event);
      }}
      onPressIn={(event) => {
        pressed.set(withSpring(1, spring.snappy));
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        pressed.set(withSpring(0, spring.snappy));
        onPressOut?.(event);
      }}
      style={[layout, style, animatedStyle, disabled ? { opacity: DISABLED_OPACITY } : null]}
    >
      {children}
    </AnimatedPressable>
  );
}
