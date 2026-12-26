import type { StatsBlock } from '@hominem/chat';
import { View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Row } from '~/components/ui/layout';
import { Surface } from '~/components/ui/surface';

import { formatBlockValue } from './format';

/** One figure per line, so a long amount never gets squeezed at any text size. */
export function StatsBlockView({ block }: { block: StatsBlock }) {
  const styles = useStyles(() => ({
    card: { paddingHorizontal: 16, paddingVertical: 16, gap: 12 },
  }));
  const { title, subtitle, facts } = block.data;

  return (
    <Surface shadow={false} style={styles.card} testID="block-stats">
      <View>
        <AppText variant="headline" accessibilityRole="header">
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="footnote" tone="mutedForeground">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {facts.map((fact, index) => {
        const value = formatBlockValue(fact.value);
        return (
          <Row
            gap={8}
            justify="space-between"
            wrap
            accessible
            accessibilityLabel={`${fact.label}, ${value}`}
            key={index}
            testID={`block-fact-${index}`}
          >
            <AppText variant="body" tone="mutedForeground">
              {fact.label}
            </AppText>
            <AppText variant="headline">{value}</AppText>
          </Row>
        );
      })}
    </Surface>
  );
}
