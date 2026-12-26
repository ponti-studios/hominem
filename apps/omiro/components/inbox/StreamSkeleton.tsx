import { View } from 'react-native';

import { useStyles } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';
import { Surface } from '~/components/ui/surface';

const ROW_TITLE_WIDTHS = ['60%', '48%', '66%', '40%', '56%'] as const;

export function StreamSkeleton() {
  const styles = useStyles((theme) => ({
    row: { flexDirection: 'row', gap: 14, marginHorizontal: 16, marginVertical: 5, padding: 16 },
    tile: {
      backgroundColor: theme.colors.border,
      borderRadius: borderRadii.md,
      height: 44,
      width: 44,
    },
    lines: { flex: 1, gap: 9, paddingTop: 4 },
    title: { height: 16 },
    preview: { height: 12, opacity: 0.7, width: '90%' },
  }));

  return (
    <View
      accessibilityLabel="Loading"
      accessibilityState={{ busy: true }}
      accessible
      testID="stream-skeleton"
    >
      {ROW_TITLE_WIDTHS.map((width) => (
        <Surface radius="xl" shadow={false} key={width} style={styles.row}>
          <View style={styles.tile} />
          <View style={styles.lines}>
            <Surface radius="sm" tone="border" shadow={false} style={[styles.title, { width }]} />
            <Surface radius="sm" tone="border" shadow={false} style={styles.preview} />
          </View>
        </Surface>
      ))}
    </View>
  );
}
