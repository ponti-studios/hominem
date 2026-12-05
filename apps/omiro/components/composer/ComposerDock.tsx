import { type ReactNode } from 'react';
import { View } from 'react-native';
import { KeyboardStickyView, useKeyboardState } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getDockMetrics } from '~/components/navigation/dock-metrics';

import {
  getDockKeyboardOffset,
  getDockRestingInset,
  getFloatingDockInset,
} from './composerDock.helpers';

// Gap between a pushed screen's home indicator and the floating composer.
const DEFAULT_CLEARANCE = 8;

interface ComposerDockProps {
  children: ReactNode;
  // From useComposerDockMetrics: the distance from the screen's bottom edge
  // to the composer's bottom edge while the keyboard is closed.
  restingInset: number;
  // The dock takes its own space in the column instead of floating over
  // the content above it, for screens whose parent resizes with the keyboard.
  inFlow?: boolean;
  testID?: string;
}

export function useComposerDockMetrics({ aboveDock = false } = {}) {
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardState((state) => state.height);
  // A tab screen runs under the floating dock, so the composer rests above it. A pushed
  // screen has no dock and only clears the home indicator.
  const restingInset = aboveDock
    ? getDockMetrics(insets.bottom).height
    : getDockRestingInset({ clearance: DEFAULT_CLEARANCE, safeAreaBottom: insets.bottom });
  return {
    inset: getFloatingDockInset({ keyboardHeight, restingInset }),
    restingInset,
  };
}

// The composer floats: it keeps its own margin from the screen edges and
// rides above the keyboard (see getDockKeyboardOffset) instead of resizing
// the screen. It sits in flow at the bottom of its screen, so at rest the
// content above it is already bounded; callers add `inset` from
// useComposerDockMetrics for the keyboard-lifted overlap only.
export function ComposerDock({ children, restingInset, inFlow, testID }: ComposerDockProps) {
  if (inFlow) {
    return (
      <View style={{ paddingBottom: restingInset, paddingHorizontal: 12 }} testID={testID}>
        {children}
      </View>
    );
  }
  return (
    // Only the composer itself takes touches; the empty space under and beside it
    // belongs to the list and the floating dock.
    <KeyboardStickyView
      offset={{ closed: 0, opened: getDockKeyboardOffset(restingInset) }}
      pointerEvents="box-none"
      testID={testID}
    >
      <View pointerEvents="box-none" style={{ paddingBottom: restingInset, paddingHorizontal: 12 }}>
        {children}
      </View>
    </KeyboardStickyView>
  );
}
