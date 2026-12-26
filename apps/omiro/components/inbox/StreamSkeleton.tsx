import { View } from 'react-native';

import { useStyles } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';
import { Column } from '~/components/ui/layout';
import { Surface } from '~/components/ui/surface';

const ROW_TITLE_WIDTHS = ['60%', '48%', '66%', '40%', '56%'] as const;

export function StreamSkeleton() {
  const styles = useStyles((theme) => ({
    tile: {
      backgroundColor: theme.colors.border,
      borderRadius: borderRadii.md,
      height: 44,
      width: 44,
    },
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
        <Surface
          gap={14}
          marginHorizontal={16}
          marginVertical={5}
          padding={16}
          row
          radius="xl"
          shadow={false}
          key={width}
        >
          <View style={styles.tile} />
          <Column fill gap={9} paddingTop={4}>
            <Surface radius="sm" tone="border" shadow={false} style={[styles.title, { width }]} />
            <Surface radius="sm" tone="border" shadow={false} style={styles.preview} />
          </Column>
        </Surface>
      ))}
    </View>
  );
}
