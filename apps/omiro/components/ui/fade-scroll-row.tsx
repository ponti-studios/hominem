import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import Svg, { Defs, Ellipse, RadialGradient, Stop } from 'react-native-svg';

import { useAppTheme, useStyles } from '~/components/theme';

const FADE_WIDTH = 64;
const FADE_HEIGHT = 64;
// The oval's centre sits this far inside the row edge, so the gradient
// reaches fully transparent before an ancestor's clip edge (the sheet's
// 20pt padding, say) can slice it — a clipped oval ends in a flat line.
const FADE_INSET = 8;
// Sub-pixel scroll offsets shouldn't leave a fade showing at the very end.
const SLACK = 1;

// A soft oval at one edge: the page colour washes the items out, with a light
// primary glow over it. Fully clear on every side, and clear before any
// clipping ancestor, so no flat line shows.
function EdgeFade({ side }: { side: 'start' | 'end' }) {
  const { background, primary } = useAppTheme().colors;
  const styles = useStyles(() => ({
    fade: { height: FADE_HEIGHT, marginTop: -FADE_HEIGHT / 2, position: 'absolute', top: '50%' },
    start: { left: FADE_INSET - FADE_WIDTH / 2 },
    end: { right: FADE_INSET - FADE_WIDTH / 2 },
  }));
  return (
    <View
      pointerEvents="none"
      style={[styles.fade, side === 'start' ? styles.start : styles.end]}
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
    </View>
  );
}

// One sideways-scrolling row. Each edge fades only while something is hidden past it.
export function FadeScrollRow({ children }: { children: ReactNode }) {
  const [offset, setOffset] = useState(0);
  const [width, setWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const styles = useStyles(() => ({ content: { gap: 8 } }));
  return (
    <View>
      <ScrollView
        contentContainerStyle={styles.content}
        horizontal
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={(next) => setContentWidth(next)}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onScroll={(event) => setOffset(event.nativeEvent.contentOffset.x)}
        scrollEventThrottle={32}
        showsHorizontalScrollIndicator={false}
      >
        {children}
      </ScrollView>
      {offset > SLACK ? <EdgeFade side="start" /> : null}
      {contentWidth - width - offset > SLACK ? <EdgeFade side="end" /> : null}
    </View>
  );
}
