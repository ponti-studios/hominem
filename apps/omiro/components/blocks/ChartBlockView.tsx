import type { ChartBlock, ChartUnit } from '@hominem/chat';
import { Text, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';

import { formatBlockValue } from './format';

function formatPoint(value: number, unit: ChartUnit): string {
  if (unit.kind === 'money') {
    return formatBlockValue({ kind: 'money', amount: value, currency: unit.currency });
  }
  return unit.suffix ? `${value} ${unit.suffix}` : String(value);
}

/** Horizontal bars: a long label gets its own line, at any text size. */
export function ChartBlockView({ block }: { block: ChartBlock }) {
  const styles = useStyles((theme) => ({
    card: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderRadius: theme.borderRadii.lg,
      borderWidth: 1,
      paddingHorizontal: 16,
      paddingVertical: 16,
      gap: 16,
    },
    header: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
    heading: { flexGrow: 1, flexShrink: 1 },
    bar: { gap: 4 },
    labels: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
    label: { ...theme.textVariants.body, color: theme.colors.foreground, flexShrink: 1 },
    fill: { backgroundColor: theme.colors.primary, borderRadius: 4, height: 8, minWidth: 4 },
  }));
  const { title, subtitle, total, unit, series } = block.data;
  const [{ points }] = series;
  const largest = Math.max(...points.map((point) => point.y));

  return (
    <View style={styles.card} testID="block-chart">
      <View style={styles.header}>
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
      </View>
      {points.map((point, index) => {
        const value = formatPoint(point.y, unit);
        return (
          <View
            accessible
            accessibilityLabel={`${point.x}, ${value}`}
            key={index}
            style={styles.bar}
            testID={`block-bar-${index}`}
          >
            <View style={styles.labels}>
              <Text style={styles.label}>{point.x}</Text>
              <AppText variant="body">{value}</AppText>
            </View>
            <View style={[styles.fill, { width: `${largest ? (point.y / largest) * 100 : 0}%` }]} />
          </View>
        );
      })}
    </View>
  );
}
