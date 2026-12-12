import { ShimmerText as KitShimmerText } from '@ponti-studios/ui/native/motion';
import { useEffect } from 'react';
import { View, type TextStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  FadeOut,
  FadeOutUp,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppLogo } from '~/components/ui/app-logo';
import { useReducedMotion } from '~/hooks/use-reduced-motion';
import { nativeMotionContracts } from '~/services/motion/native-motion';
import t from '~/translations';

// Theme adapter over the shared ShimmerText: the sweep erases glyphs to `fade`
// (the surface the label sits on), defaulting to the page background.
export function ShimmerText({
  fade,
  label,
  style,
}: {
  fade?: string;
  label: string;
  style?: TextStyle;
}) {
  const { background } = useAppTheme().colors;
  return <KitShimmerText fadeColor={fade ?? background} label={label} style={style} />;
}

const LOGO_WIDTH = 24;
const BOB_MS = 900;

// The logo, bobbing gently while the reply is on its way. Off a shared value, so it runs on the UI
// thread; under Reduce Motion it just sits there.
function ThinkingLogo({ reduced }: { reduced: boolean }) {
  const bob = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      return;
    }
    bob.set(
      withRepeat(withTiming(1, { duration: BOB_MS, easing: Easing.inOut(Easing.ease) }), -1, true),
    );
    return () => cancelAnimation(bob);
  }, [bob, reduced]);

  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(bob.value, [0, 1], [1.5, -1.5]) }],
  }));

  return (
    <Animated.View style={reduced ? undefined : style}>
      <AppLogo width={LOGO_WIDTH} />
    </Animated.View>
  );
}

export function ChatThinkingIndicator() {
  const styles = useStyles((theme) => ({
    container: { alignSelf: 'stretch' },
    row: { alignItems: 'center', flexDirection: 'row', gap: 10 },
    label: { color: theme.colors.mutedForeground, fontSize: 15 },
  }));
  const reducedMotion = useReducedMotion();
  const { background } = useAppTheme().colors;

  return (
    <Animated.View
      accessibilityLabel={t.chat.thinkingIndicator}
      accessibilityRole="progressbar"
      exiting={
        reducedMotion
          ? FadeOut.duration(nativeMotionContracts.duration.quick)
          : FadeOutUp.duration(nativeMotionContracts.duration.quick)
      }
      style={styles.container}
      testID="chat-assistant-activity"
    >
      <View style={styles.row}>
        <ThinkingLogo reduced={reducedMotion} />
        <KitShimmerText
          fadeColor={background}
          label={t.chat.generation.thinking}
          style={styles.label}
        />
      </View>
    </Animated.View>
  );
}
