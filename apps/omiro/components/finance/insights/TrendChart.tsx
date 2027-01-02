import * as Haptics from 'expo-haptics';
import { Fragment, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

import { useAppTheme } from '~/components/theme';
import type { Theme } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Column, Row } from '~/components/ui/layout';

import { amountScale, columnAt, columnCentre, linePath, type ChartValues } from './chart-geometry';

export const CHART_HEIGHT = 160;

const DASH = '4 4';
const MAX_BAR_WIDTH = 28;
const DIMMED = 0.35;

interface ChartSeries {
  color: keyof Theme['colors'];
  dashed?: boolean;
  values: ChartValues;
}

interface TrendChartProps {
  bars?: ChartSeries;
  /** What one point says, for VoiceOver. */
  describe: (index: number) => string;
  /** The names of the first and last points. */
  ends: readonly [string, string];
  /** The whole chart in a sentence, for VoiceOver. */
  label: string;
  lines?: readonly ChartSeries[];
  marker?: { color: keyof Theme['colors']; index: number };
  onSelect: (index: number | null) => void;
  reference?: number;
  selected: number | null;
  testID: string;
}

/**
 * Amounts over time. Drag across it or tap to read a point; the screen shows the reading in its own
 * headline, so nothing is drawn under the finger. VoiceOver steps through points as an adjustable.
 */
export function TrendChart({
  bars,
  describe,
  ends,
  label,
  lines = [],
  marker,
  onSelect,
  reference,
  selected,
  testID,
}: TrendChartProps) {
  const { colors } = useAppTheme();
  const [width, setWidth] = useState(0);
  const series = bars ? [bars, ...lines] : lines;
  const count = Math.max(1, ...series.map(({ values }) => values.length));
  const toY = amountScale(
    [...series.flatMap(({ values }) => values), ...(reference ? [reference] : [])],
    CHART_HEIGHT,
  );
  const band = width / count;
  const barWidth = Math.min(MAX_BAR_WIDTH, band * 0.7);

  function select(index: number | null) {
    if (index !== null && index !== selected) {
      void Haptics.selectionAsync();
    }
    onSelect(index);
  }

  const scrub = Gesture.Pan()
    .activeOffsetX([-8, 8])
    .failOffsetY([-12, 12])
    .runOnJS(true)
    .onUpdate(({ x }) => select(columnAt(x, count, width)))
    .onEnd(() => select(null));
  const tap = Gesture.Tap()
    .runOnJS(true)
    .onEnd(({ x }) => {
      const index = columnAt(x, count, width);
      select(index === selected ? null : index);
    });

  const dot = (values: ChartValues | undefined, index: number, color: string) => {
    const value = values?.[index] ?? null;
    return value === null ? null : (
      <Circle
        cx={columnCentre(index, count, width)}
        cy={toY(value)}
        fill={color}
        r={4.5}
        stroke={colors.card}
        strokeWidth={1.5}
      />
    );
  };
  const rule = (amount: number, color: string, dashed: boolean) => (
    <Line
      stroke={color}
      strokeDasharray={dashed ? DASH : undefined}
      x1={0}
      x2={width}
      y1={toY(amount)}
      y2={toY(amount)}
    />
  );

  return (
    <Column gap={6}>
      <GestureDetector gesture={Gesture.Race(scrub, tap)}>
        <View
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          accessibilityLabel={label}
          accessibilityRole="adjustable"
          accessibilityValue={selected === null ? undefined : { text: describe(selected) }}
          accessible
          onAccessibilityAction={({ nativeEvent }) => {
            const step = nativeEvent.actionName === 'increment' ? 1 : -1;
            const from = selected ?? (step > 0 ? -1 : count);
            select(Math.min(count - 1, Math.max(0, from + step)));
          }}
          onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
          style={{ height: CHART_HEIGHT }}
          testID={testID}
        >
          {width > 0 ? (
            <Svg height={CHART_HEIGHT} width={width}>
              {rule(0, colors.border, false)}
              {reference ? rule(reference, colors.warningText, true) : null}
              {bars?.values.map((value, index) =>
                value ? (
                  <Rect
                    fill={colors[bars.color]}
                    height={Math.max(1, toY(0) - toY(value))}
                    key={index}
                    opacity={selected === null || selected === index ? 1 : DIMMED}
                    rx={Math.min(4, barWidth / 2)}
                    width={barWidth}
                    x={columnCentre(index, count, width) - barWidth / 2}
                    y={toY(value)}
                  />
                ) : null,
              )}
              {lines.map(({ color, dashed, values }, index) => (
                <Path
                  d={linePath(values, width, toY)}
                  fill="none"
                  key={index}
                  stroke={colors[color]}
                  strokeDasharray={dashed ? DASH : undefined}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={dashed ? 1.5 : 2.5}
                />
              ))}
              {selected !== null && lines.length > 0 ? (
                <Line
                  stroke={colors.tertiary}
                  x1={columnCentre(selected, count, width)}
                  x2={columnCentre(selected, count, width)}
                  y1={0}
                  y2={CHART_HEIGHT}
                />
              ) : null}
              {marker ? dot(lines[0]?.values, marker.index, colors[marker.color]) : null}
              {selected === null
                ? null
                : lines.map(({ values }, index) => (
                    <Fragment key={index}>{dot(values, selected, colors.foreground)}</Fragment>
                  ))}
            </Svg>
          ) : null}
        </View>
      </GestureDetector>
      <Row accessibilityElementsHidden justify="space-between">
        {ends.map((end, index) => (
          <AppText key={index} tone="mutedForeground" variant="caption1">
            {end}
          </AppText>
        ))}
      </Row>
    </Column>
  );
}
