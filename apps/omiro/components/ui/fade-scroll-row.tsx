import { type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';

import { useAppTheme, useStyles } from '~/components/theme';

const FADE_WIDTH = 64;
const FADE_HEIGHT = 64;
const FADE_INSET = 8;
const SLACK = 1;

function EdgeFade({
  animatedStyle,
  side,
}: {
  animatedStyle: ReturnType<typeof useAnimatedStyle>;
  side: 'start' | 'end';
}) {
  const { background, primary } = useAppTheme().colors;
  const styles = useStyles(() => ({
    fade: { height: FADE_HEIGHT, marginTop: -FADE_HEIGHT / 2, position: 'absolute', top: '50%' },
    start: { left: FADE_INSET - FADE_WIDTH / 2 },
    end: { right: FADE_INSET - FADE_WIDTH / 2 },
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.fade, side === 'start' ? styles.start : styles.end, animatedStyle]}
      testID={`fade-${side}`}
    >
      <Svg height={FADE_HEIGHT} width={FADE_WIDTH}>
        <Defs>
          <RadialGradient id="wash">
            <Stop offset="0" stopColor={background} stopOpacity="1" />
            <Stop offset="0.25" stopColor={background} stopOpacity="1" />
            <Stop offset="0.75" stopColor={background} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="glow">
            <Stop offset="0" stopColor={primary} stopOpacity="0.2" />
            <Stop offset="0.75" stopColor={primary} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Ellipse cx="50%" cy="50%" fill="url(#wash)" rx="50%" ry="50%" />
        <Ellipse cx="50%" cy="50%" fill="url(#glow)" rx="50%" ry="50%" />
      </Svg>
    </Animated.View>
  );
}

export function FadeScrollRow({ children }: { children: ReactNode }) {
  const offset = useSharedValue(0);
  const width = useSharedValue(0);
  const contentWidth = useSharedValue(0);
  const styles = useStyles(() => ({ content: { gap: 8 } }));
  const scrollHandler = useAnimatedScrollHandler((event) => {
    offset.set(event.contentOffset.x);
  });
  const startOpacity = useAnimatedStyle(() => ({
    opacity: offset.value > SLACK ? 1 : 0,
  }));
  const endOpacity = useAnimatedStyle(() => ({
    opacity: contentWidth.value - width.value - offset.value > SLACK ? 1 : 0,
  }));
  return (
    <View>
      <Animated.ScrollView
        contentContainerStyle={styles.content}
        horizontal
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={(next) => {
          contentWidth.set(next);
        }}
        onLayout={(event) => {
          width.set(event.nativeEvent.layout.width);
        }}
        onScroll={scrollHandler}
        scrollEventThrottle={32}
        showsHorizontalScrollIndicator={false}
      >
        {children}
      </Animated.ScrollView>
      <EdgeFade animatedStyle={startOpacity} side="start" />
      <EdgeFade animatedStyle={endOpacity} side="end" />
    </View>
  );
}
