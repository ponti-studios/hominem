import { type ReactNode, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { useAppTheme } from '~/components/theme';
import { duration, spring } from '~/components/theme/motion';

import { Surface } from './surface';

const DISMISS_DISTANCE = 120;
const DISMISS_VELOCITY = 900;
const SHEET_SPRING = spring.smooth;
const SHEET_INSET = 8;
const SCRIM_OPACITY = 0.25;

interface BottomSheetProps {
  children: ReactNode;
  maxHeight?: number;
  onClose: () => void;
  testID?: string;
  visible: boolean;
}

export function BottomSheet({ children, maxHeight, onClose, testID, visible }: BottomSheetProps) {
  const theme = useAppTheme();
  const { bottom } = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) {
    setMounted(true);
  }
  const progress = useSharedValue(0);
  const dragY = useSharedValue(0);
  const sheetHeight = useSharedValue(windowHeight);

  useEffect(() => {
    if (visible) {
      dragY.set(0);
      progress.set(
        reducedMotion ? withTiming(1, { duration: duration.quick }) : withSpring(1, SHEET_SPRING),
      );
      return;
    }
    progress.set(
      withTiming(0, { duration: duration.quick }, (finished) => {
        'worklet';
        if (finished) {
          scheduleOnRN(setMounted, false);
        }
      }),
    );
  }, [dragY, progress, reducedMotion, visible]);

  const pan = Gesture.Pan()
    .onUpdate((event) => {
      'worklet';
      dragY.set(Math.max(0, event.translationY));
    })
    .onEnd((event) => {
      'worklet';
      if (event.translationY > DISMISS_DISTANCE || event.velocityY > DISMISS_VELOCITY) {
        scheduleOnRN(onClose);
        return;
      }
      dragY.set(withSpring(0, SHEET_SPRING));
    });

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * sheetHeight.value + dragY.value }],
  }));
  const scrimStyle = useAnimatedStyle(() => ({
    opacity: Math.min(progress.value, 1) * SCRIM_OPACITY,
  }));

  return (
    <Modal
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
      transparent
      visible={mounted}
    >
      <GestureHandlerRootView style={styles.root}>
        <Animated.View
          style={[styles.scrim, { backgroundColor: theme.colors.overlayScrim }, scrimStyle]}
        >
          <Pressable
            accessibilityLabel="Close"
            accessibilityRole="button"
            onPress={onClose}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
        <KeyboardAvoidingView behavior="padding" pointerEvents="box-none" style={styles.avoiding}>
          <Animated.View
            onLayout={(event) => sheetHeight.set(event.nativeEvent.layout.height)}
            style={[
              styles.sheet,
              {
                marginBottom: Math.max(bottom, SHEET_INSET),
                maxHeight: maxHeight ?? windowHeight * 0.85,
              },
              sheetStyle,
            ]}
            testID={testID}
          >
            <Surface radius="2xl" style={styles.surface}>
              <GestureDetector gesture={pan}>
                <View style={styles.grabberArea}>
                  <View
                    style={[styles.grabber, { backgroundColor: theme.colors.mutedForeground }]}
                  />
                </View>
              </GestureDetector>
              {children}
            </Surface>
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  avoiding: { flex: 1, justifyContent: 'flex-end' },
  scrim: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  // Shrinks above the keyboard, so a tall sheet scrolls instead of leaving the top of the screen.
  sheet: { flexShrink: 1, marginHorizontal: SHEET_INSET },
  surface: { flexShrink: 1, overflow: 'hidden', paddingBottom: 20, paddingHorizontal: 20 },
  grabberArea: { alignItems: 'center', height: 28, justifyContent: 'center' },
  grabber: { borderRadius: 3, height: 5, opacity: 0.4, width: 36 },
});
