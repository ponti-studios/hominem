import type { StatsBlock } from '@hominem/chat';
import { View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';

import { formatBlockValue } from './format';

/** One figure per line, so a long amount never gets squeezed at any text size. */
export function StatsBlockView({ block }: { block: StatsBlock }) {
  const styles = useStyles((theme) => ({
    card: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderRadius: theme.borderRadii.lg,
      borderWidth: 1,
      paddingHorizontal: 16,
      paddingVertical: 16,
      gap: 12,
    },
    fact: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  }));
  const { title, subtitle, facts } = block.data;

  return (
    <View style={styles.card} testID="block-stats">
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
          <View
            accessible
            accessibilityLabel={`${fact.label}, ${value}`}
            key={index}
            style={styles.fact}
            testID={`block-fact-${index}`}
          >
            <AppText variant="body" tone="mutedForeground">
              {fact.label}
            </AppText>
            <AppText variant="headline">{value}</AppText>
          </View>
        );
      })}
    </View>
  );
}
