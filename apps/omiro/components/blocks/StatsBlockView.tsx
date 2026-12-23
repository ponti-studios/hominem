import type { StatsBlock } from '@hominem/chat';
import { Text, View } from 'react-native';

import { useStyles } from '~/components/theme';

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
    title: { ...theme.textVariants.headline, color: theme.colors.foreground },
    secondary: { ...theme.textVariants.footnote, color: theme.colors.mutedForeground },
    fact: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
    label: { ...theme.textVariants.body, color: theme.colors.mutedForeground },
    value: { ...theme.textVariants.headline, color: theme.colors.foreground },
  }));
  const { title, subtitle, facts } = block.data;

  return (
    <View style={styles.card} testID="block-stats">
      <View>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.secondary}>{subtitle}</Text> : null}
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
            <Text style={styles.label}>{fact.label}</Text>
            <Text style={styles.value}>{value}</Text>
          </View>
        );
      })}
    </View>
  );
}
