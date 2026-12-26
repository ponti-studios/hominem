import type { WithSpringConfig, WithTimingConfig } from 'react-native-reanimated';
import {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutUp,
  LinearTransition,
} from 'react-native-reanimated';

export const duration = { press: 80, quick: 150, standard: 300, slow: 600 };

/** One cycle of each animation that repeats. */
export const loop = { voice: 700, shimmer: 750, bob: 900, statusPulse: 1100, float: 1800 };

/** The launch mark leaving for its place, and the plain fade that replaces it under Reduce Motion. */
export const launch = { travel: 450, reducedFade: 200 };

export const easing = {
  enter: Easing.bezier(0, 0, 0.2, 1),
  exit: Easing.bezier(0.4, 0, 1, 1),
  breathe: Easing.inOut(Easing.ease),
  hop: Easing.out(Easing.quad),
  launch: Easing.bezier(0.22, 0.9, 0.24, 1),
};

// Plain values and view transitions stay separate exports: a worklet copies whatever object it
// reads to the UI thread, and the transition builders must not go with it.
export const timing = {
  enter: { duration: duration.standard, easing: easing.enter },
  exit: { duration: duration.quick, easing: easing.exit },
} satisfies Record<string, WithTimingConfig>;

export const spring = {
  snappy: { duration: 350, dampingRatio: 0.85 },
  smooth: { duration: 500, dampingRatio: 1 },
  hop: { damping: 14, stiffness: 320 },
  screen: { damping: 18, mass: 0.8, stiffness: 200, overshootClamping: false },
} satisfies Record<string, WithSpringConfig>;

export const pressScale = { control: 0.96, row: 0.98 };

export const transition = {
  fadeIn: FadeIn.duration(duration.quick),
  fadeInStandard: FadeIn.duration(duration.standard),
  fadeOut: FadeOut.duration(duration.quick),
  layout: LinearTransition.duration(duration.quick),
};

const sliding = {
  entering: FadeInDown.duration(duration.quick),
  exiting: FadeOutUp.duration(duration.quick),
  layout: transition.layout,
};

const still = { entering: transition.fadeIn, exiting: transition.fadeOut, layout: undefined };

/** How a row or banner comes and goes: it slides as it fades, or only fades under Reduce Motion. */
export function rowMotion(reducedMotion: boolean) {
  return reducedMotion ? still : sliding;
}
