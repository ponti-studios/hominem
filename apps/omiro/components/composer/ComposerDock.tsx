import { type ReactNode } from 'react';
import { View } from 'react-native';
import { KeyboardStickyView, useKeyboardState } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '~/components/theme';

import {
  getDockKeyboardOffset,
  getDockRestingInset,
  getFloatingDockInset,
} from './composerDock.helpers';

const DEFAULT_CLEARANCE = 8;

interface ComposerDockProps {
  children: ReactNode;
  restingInset: number;
  inFlow?: boolean;
  testID?: string;
}

export function useComposerDockMetrics() {
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardState((state) => state.height);
  const restingInset = getDockRestingInset({
    clearance: DEFAULT_CLEARANCE,
    safeAreaBottom: insets.bottom,
  });
  return {
    inset: getFloatingDockInset({ keyboardHeight, restingInset }),
    restingInset,
  };
}

export function ComposerDock({ children, restingInset, inFlow, testID }: ComposerDockProps) {
  const { background } = useAppTheme().colors;
  const ground = {
    backgroundColor: background,
    paddingBottom: restingInset,
    paddingHorizontal: 12,
    paddingTop: 6,
  };
  if (inFlow) {
    return (
      <View style={ground} testID={testID}>
        {children}
      </View>
    );
  }
  return (
    <KeyboardStickyView
      offset={{ closed: 0, opened: getDockKeyboardOffset(restingInset) }}
      pointerEvents="box-none"
      testID={testID}
    >
      <View pointerEvents="box-none" style={ground}>
        {children}
      </View>
    </KeyboardStickyView>
  );
}
