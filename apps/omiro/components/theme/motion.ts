import type { WithSpringConfig, WithTimingConfig } from 'react-native-reanimated';
import {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutUp,
  LinearTransition,
} from 'react-native-reanimated';

const QUICK_MS = 150;
const STANDARD_MS = 300;

// Plain values and view transitions stay separate exports: a worklet copies whatever object it
// reads to the UI thread, and the transition builders must not go with it.
export const timing = {
  enter: { duration: STANDARD_MS, easing: Easing.bezier(0, 0, 0.2, 1) },
  exit: { duration: QUICK_MS, easing: Easing.bezier(0.4, 0, 1, 1) },
} satisfies Record<string, WithTimingConfig>;

export const spring = {
  snappy: { duration: 350, dampingRatio: 0.85 },
  smooth: { duration: 500, dampingRatio: 1 },
} satisfies Record<string, WithSpringConfig>;

export const pressScale = { control: 0.96, row: 0.98 };

export const transition = {
  fadeIn: FadeIn.duration(QUICK_MS),
  fadeOut: FadeOut.duration(QUICK_MS),
  layout: LinearTransition.duration(QUICK_MS),
};

const sliding = {
  entering: FadeInDown.duration(QUICK_MS),
  exiting: FadeOutUp.duration(QUICK_MS),
  layout: transition.layout,
};

const still = { entering: transition.fadeIn, exiting: transition.fadeOut, layout: undefined };

/** How a row or banner comes and goes: it slides as it fades, or only fades under Reduce Motion. */
export function rowMotion(reducedMotion: boolean) {
  return reducedMotion ? still : sliding;
}
