import type { ChartBlock, ChartUnit } from '@hominem/chat';
import { View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Row, Column } from '~/components/ui/layout';
import { Surface } from '~/components/ui/surface';

import { formatBlockValue } from './format';

function formatPoint(value: number, unit: ChartUnit): string {
  if (unit.kind === 'money') {
    return formatBlockValue({ kind: 'money', amount: value, currency: unit.currency });
  }
  return unit.suffix ? `${value} ${unit.suffix}` : String(value);
}

/** Horizontal bars: a long label gets its own line, at any text size. */
export function ChartBlockView({ block }: { block: ChartBlock }) {
  const styles = useStyles(() => ({
    card: { paddingHorizontal: 16, paddingVertical: 16, gap: 16 },
    heading: { flexGrow: 1, flexShrink: 1 },
    label: { flexShrink: 1 },
    fill: { height: 8, minWidth: 4 },
  }));
  const { title, subtitle, total, unit, series } = block.data;
  const [{ points }] = series;
  const largest = Math.max(...points.map((point) => point.y));

  return (
    <Surface shadow={false} style={styles.card} testID="block-chart">
      <Row gap={12} wrap>
        <View style={styles.heading}>
          <AppText variant="headline" accessibilityRole="header">
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="footnote" tone="mutedForeground">
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {total ? <AppText variant="headline">{formatBlockValue(total)}</AppText> : null}
      </Row>
      {points.map((point, index) => {
        const value = formatPoint(point.y, unit);
        return (
          <Column
            gap={4}
            accessible
            accessibilityLabel={`${point.x}, ${value}`}
            key={index}
            testID={`block-bar-${index}`}
          >
            <Row gap={8} justify="space-between" wrap>
              <AppText variant="body" style={styles.label}>
                {point.x}
              </AppText>
              <AppText variant="body">{value}</AppText>
            </Row>
            <Surface
              radius="sm"
              tone="primary"
              shadow={false}
              style={[styles.fill, { width: `${largest ? (point.y / largest) * 100 : 0}%` }]}
            />
          </Column>
        );
      })}
    </Surface>
  );
}
