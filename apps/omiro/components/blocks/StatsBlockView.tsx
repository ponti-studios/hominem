import type { StatsBlock } from '@hominem/chat';
import { View } from 'react-native';

import { AppText } from '~/components/ui/app-text';
import { Row } from '~/components/ui/layout';
import { Surface } from '~/components/ui/surface';

import { formatBlockValue, isFigure } from './format';

/** One figure per line, so a long amount never gets squeezed at any text size. */
export function StatsBlockView({ block }: { block: StatsBlock }) {
  const { title, subtitle, facts } = block.data;

  return (
    <Surface
      paddingHorizontal={16}
      paddingVertical={16}
      gap={12}
      shadow={false}
      testID="block-stats"
    >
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
            <AppText flexShrink={1} variant="body" tone="mutedForeground">
              {fact.label}
            </AppText>
            <AppText flexShrink={1} numeric={isFigure(fact.value)} variant="headline">
              {value}
            </AppText>
          </Row>
        );
      })}
    </Surface>
  );
}
