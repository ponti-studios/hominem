import type { ChartBlock, ChartUnit } from '@hominem/chat';
import { Text, View } from 'react-native';

import { useStyles } from '~/components/theme';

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
    title: { ...theme.textVariants.headline, color: theme.colors.foreground },
    secondary: { ...theme.textVariants.footnote, color: theme.colors.mutedForeground },
    total: { ...theme.textVariants.headline, color: theme.colors.foreground },
    bar: { gap: 4 },
    labels: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
    label: { ...theme.textVariants.body, color: theme.colors.foreground, flexShrink: 1 },
    value: { ...theme.textVariants.body, color: theme.colors.foreground },
    fill: { backgroundColor: theme.colors.primary, borderRadius: 4, height: 8, minWidth: 4 },
  }));
  const { title, subtitle, total, unit, series } = block.data;
  const [{ points }] = series;
  const largest = Math.max(...points.map((point) => point.y));

  return (
    <View style={styles.card} testID="block-chart">
      <View style={styles.header}>
        <View style={styles.heading}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {subtitle ? <Text style={styles.secondary}>{subtitle}</Text> : null}
        </View>
        {total ? <Text style={styles.total}>{formatBlockValue(total)}</Text> : null}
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
              <Text style={styles.value}>{value}</Text>
            </View>
            <View style={[styles.fill, { width: `${largest ? (point.y / largest) * 100 : 0}%` }]} />
          </View>
        );
      })}
    </View>
  );
}
