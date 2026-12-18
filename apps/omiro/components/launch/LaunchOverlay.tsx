import { useNativeTheme } from '@ponti-studios/ui/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { AuthMascot } from '~/components/auth/AuthMascot';
import { LAUNCH_SCALE } from '~/components/auth/brand-layout';
import { useReducedMotion } from '~/hooks/use-reduced-motion';
import { setLaunchPhase } from '~/services/launch/launch-phase';

const MIN_HOLD_SIGNED_OUT_MS = 800;
const MIN_HOLD_SIGNED_IN_MS = 600;
const MIN_HOLD_REDUCED_MS = 300;
const FAILSAFE_MS = 4000;
const LEAVE_MS = 450;
const REDUCED_MS = 200;

interface LaunchOverlayProps {
  settled: boolean;
  destination: 'login' | 'app';
  onShown: () => void;
}

export function LaunchOverlay({ settled, destination, onShown }: LaunchOverlayProps) {
  const colors = useNativeTheme().colors;
  const reducedMotion = useReducedMotion();
  const [shown, setShown] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);
  const shownAtRef = useRef(0);
  const exit = useSharedValue(0);
  const backdrop = useSharedValue(1);

  const handleLoad = useCallback(() => {
    shownAtRef.current = Date.now();
    setShown(true);
    onShown();
  }, [onShown]);

  useEffect(() => {
    if (leaving) {
      return;
    }
    const hold = reducedMotion
      ? MIN_HOLD_REDUCED_MS
      : destination === 'login'
        ? MIN_HOLD_SIGNED_OUT_MS
        : MIN_HOLD_SIGNED_IN_MS;
    const wait =
      settled && shown ? Math.max(0, hold - (Date.now() - shownAtRef.current)) : FAILSAFE_MS;
    const id = setTimeout(() => setLeaving(true), wait);
    return () => clearTimeout(id);
  }, [destination, leaving, reducedMotion, settled, shown]);

  useEffect(() => {
    if (!leaving) {
      return;
    }
    const duration = reducedMotion ? REDUCED_MS : LEAVE_MS;
    setLaunchPhase('travel');
    exit.set(withTiming(1, { duration, easing: Easing.bezier(0.22, 0.9, 0.24, 1) }));
    backdrop.set(withTiming(0, { duration }));

    const id = setTimeout(() => {
      setLaunchPhase('done');
      setGone(true);
    }, duration + 40);
    return () => clearTimeout(id);
  }, [backdrop, exit, leaving, reducedMotion]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));
  const groupStyle = useAnimatedStyle(() => ({
    opacity: 1 - exit.value,
    transform: [{ scale: 1 + exit.value * 0.15 }],
  }));

  if (gone) {
    return null;
  }

  return (
    <Animated.View pointerEvents={leaving ? 'none' : 'auto'} style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }, backdropStyle]}
      />
      <Animated.View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={[styles.centre, groupStyle]}
      >
        <View style={styles.launchScale}>
          <AuthMascot floating={false} greet onLoad={handleLoad} />
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  centre: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  launchScale: { transform: [{ scale: LAUNCH_SCALE }] },
});
