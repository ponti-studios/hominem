import type { TimelineBlock } from '@hominem/chat';
import { View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';

/** A rail of items in order: dots for dated ones, numbers for steps. */
export function TimelineBlockView({ block }: { block: TimelineBlock }) {
  const styles = useStyles((theme) => ({
    card: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderRadius: theme.borderRadii.lg,
      borderWidth: 1,
      paddingHorizontal: 16,
      paddingVertical: 16,
    },
    header: { marginBottom: 12 },
    item: { flexDirection: 'row', gap: 12 },
    rail: { alignItems: 'center', minWidth: 20 },
    dot: {
      backgroundColor: theme.colors.primary,
      borderRadius: 5,
      height: 10,
      marginTop: 4,
      width: 10,
    },
    line: { backgroundColor: theme.colors.border, flex: 1, marginTop: 4, width: 2 },
    content: { flex: 1, paddingBottom: 16 },
  }));
  const { title, subtitle, items, totalItems } = block.data;
  const hidden = (totalItems ?? items.length) - items.length;

  return (
    <View style={styles.card} testID="block-timeline">
      <View style={styles.header}>
        <AppText variant="headline" accessibilityRole="header">
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="footnote" tone="mutedForeground">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {items.map((entry, index) => (
        <View
          accessible
          accessibilityLabel={[entry.time ?? `Step ${index + 1}`, entry.title, entry.detail]
            .filter(Boolean)
            .join(', ')}
          key={index}
          style={styles.item}
          testID={`block-event-${index}`}
        >
          <View style={styles.rail}>
            {entry.time ? (
              <View style={styles.dot} />
            ) : (
              <AppText variant="headline" tone="primary">
                {index + 1}
              </AppText>
            )}
            {index < items.length - 1 ? <View style={styles.line} /> : null}
          </View>
          <View style={styles.content}>
            {entry.time ? (
              <AppText variant="footnote" tone="mutedForeground">
                {entry.time}
              </AppText>
            ) : null}
            <AppText variant="body">{entry.title}</AppText>
            {entry.detail ? (
              <AppText variant="footnote" tone="mutedForeground">
                {entry.detail}
              </AppText>
            ) : null}
          </View>
        </View>
      ))}
      {hidden > 0 ? (
        <AppText variant="footnote" tone="mutedForeground">{`${hidden} more not shown`}</AppText>
      ) : null}
    </View>
  );
}
