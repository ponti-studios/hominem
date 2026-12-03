import { Image } from 'expo-image';
import { useEffect } from 'react';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { useReducedMotion } from '~/hooks/use-reduced-motion';

import { MASCOT_HEIGHT, MASCOT_WIDTH } from './brand-layout';

const FLOAT_DISTANCE = 5;
const FLOAT_DURATION_MS = 1800;

interface AuthMascotProps {
  // Gently bob up and down. The launch overlay turns this off: the native splash it continues from is
  // a still image.
  floating?: boolean;
  // Do the little hello bounce once on mount.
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
          duration: FLOAT_DURATION_MS,
          easing: Easing.inOut(Easing.ease),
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
    // Short and snappy: a quick rise, then a stiff spring that settles in well under half a second.
    greetScale.set(
      withSequence(
        withTiming(0.96, { duration: 0 }),
        withTiming(1.07, { duration: 160, easing: Easing.out(Easing.quad) }),
        withSpring(1, { damping: 14, stiffness: 320 }),
      ),
    );
    greetY.set(
      withSequence(
        withTiming(-6, { duration: 160, easing: Easing.out(Easing.quad) }),
        withSpring(0, { damping: 14, stiffness: 320 }),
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
