import type { TimelineBlock } from '@hominem/chat';
import { View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Row, Column } from '~/components/ui/layout';
import { Surface } from '~/components/ui/surface';
import t from '~/translations';

/** A rail of items in order: dots for dated ones, numbers for steps. */
export function TimelineBlockView({ block }: { block: TimelineBlock }) {
  const styles = useStyles((theme) => ({
    dot: {
      backgroundColor: theme.colors.primary,
      borderRadius: 5,
      height: 10,
      marginTop: 4,
      width: 10,
    },
    line: { backgroundColor: theme.colors.border, flex: 1, marginTop: 4, width: 2 },
  }));
  const { title, subtitle, items, totalItems } = block.data;
  const hidden = (totalItems ?? items.length) - items.length;

  return (
    <Surface paddingHorizontal={16} paddingVertical={16} shadow={false} testID="block-timeline">
      <Column marginBottom={12}>
        <AppText variant="headline" accessibilityRole="header">
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="footnote" tone="mutedForeground">
            {subtitle}
          </AppText>
        ) : null}
      </Column>
      {items.map((entry, index) => (
        <Row
          gap={12}
          accessible
          accessibilityLabel={[entry.time ?? `Step ${index + 1}`, entry.title, entry.detail]
            .filter(Boolean)
            .join(', ')}
          key={index}
          testID={`block-event-${index}`}
        >
          <Column align="center" minWidth={20}>
            {entry.time ? (
              <View style={styles.dot} />
            ) : (
              <AppText numeric variant="headline" tone="primary">
                {index + 1}
              </AppText>
            )}
            {index < items.length - 1 ? <View style={styles.line} /> : null}
          </Column>
          <Column fill paddingBottom={16}>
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
          </Column>
        </Row>
      ))}
      {hidden > 0 ? (
        <AppText variant="footnote" tone="mutedForeground">
          {t.blocks.notShown(hidden)}
        </AppText>
      ) : null}
    </Surface>
  );
}
