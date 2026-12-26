import { Image } from 'expo-image';
import { useEffect } from 'react';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { duration, easing, loop, spring } from '~/components/theme/motion';
import { useReducedMotion } from '~/hooks/use-reduced-motion';

import { MASCOT_HEIGHT, MASCOT_WIDTH } from './brand-layout';

const FLOAT_DISTANCE = 5;

interface AuthMascotProps {
  floating?: boolean;
  greet?: boolean;
  onLoad?: () => void;
}

export function AuthMascot({ floating = true, greet = false, onLoad }: AuthMascotProps) {
  const reducedMotion = useReducedMotion();
  const floatY = useSharedValue(0);
  const greetScale = useSharedValue(1);
  const greetY = useSharedValue(0);

  useEffect(() => {
    if (!floating || reducedMotion) {
      return;
    }
    floatY.set(
      withRepeat(
        withTiming(-FLOAT_DISTANCE, {
          duration: loop.float,
          easing: easing.breathe,
        }),
        -1,
        true,
      ),
    );

    return () => cancelAnimation(floatY);
  }, [floatY, floating, reducedMotion]);

  useEffect(() => {
    if (!greet || reducedMotion) {
      return;
    }
    greetScale.set(
      withSequence(
        withTiming(0.96, { duration: 0 }),
        withTiming(1.07, { duration: duration.quick, easing: easing.hop }),
        withSpring(1, spring.hop),
      ),
    );
    greetY.set(
      withSequence(
        withTiming(-6, { duration: duration.quick, easing: easing.hop }),
        withSpring(0, spring.hop),
      ),
    );
  }, [greet, greetScale, greetY, reducedMotion]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: floatY.value + greetY.value }, { scale: greetScale.value }],
  }));

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={animatedStyle}
    >
      <Image
        contentFit="contain"
        onLoad={onLoad}
        source={require('~/assets/images/omiro-auth-mascot.png')}
        style={{ width: MASCOT_WIDTH, height: MASCOT_HEIGHT }}
      />
    </Animated.View>
  );
}
