import type { TimelineBlock } from '@hominem/chat';
import { Text, View } from 'react-native';

import { useStyles } from '~/components/theme';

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
    title: { ...theme.textVariants.headline, color: theme.colors.foreground },
    secondary: { ...theme.textVariants.footnote, color: theme.colors.mutedForeground },
    item: { flexDirection: 'row', gap: 12 },
    rail: { alignItems: 'center', minWidth: 20 },
    dot: {
      backgroundColor: theme.colors.primary,
      borderRadius: 5,
      height: 10,
      marginTop: 4,
      width: 10,
    },
    number: { ...theme.textVariants.headline, color: theme.colors.primary },
    line: { backgroundColor: theme.colors.border, flex: 1, marginTop: 4, width: 2 },
    content: { flex: 1, paddingBottom: 16 },
    label: { ...theme.textVariants.body, color: theme.colors.foreground },
  }));
  const { title, subtitle, items, totalItems } = block.data;
  const hidden = (totalItems ?? items.length) - items.length;

  return (
    <View style={styles.card} testID="block-timeline">
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.secondary}>{subtitle}</Text> : null}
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
              <Text style={styles.number}>{index + 1}</Text>
            )}
            {index < items.length - 1 ? <View style={styles.line} /> : null}
          </View>
          <View style={styles.content}>
            {entry.time ? <Text style={styles.secondary}>{entry.time}</Text> : null}
            <Text style={styles.label}>{entry.title}</Text>
            {entry.detail ? <Text style={styles.secondary}>{entry.detail}</Text> : null}
          </View>
        </View>
      ))}
      {hidden > 0 ? <Text style={styles.secondary}>{`${hidden} more not shown`}</Text> : null}
    </View>
  );
}
