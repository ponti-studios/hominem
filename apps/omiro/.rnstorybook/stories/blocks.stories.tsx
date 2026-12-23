import empty from '@hominem/chat/fixtures/blocks/empty.json';
import groceries from '@hominem/chat/fixtures/blocks/groceries.json';
import longLabels from '@hominem/chat/fixtures/blocks/long-labels.json';
import monthlyStats from '@hominem/chat/fixtures/blocks/monthly-stats.json';
import spendingChart from '@hominem/chat/fixtures/blocks/spending-chart.json';
import steps from '@hominem/chat/fixtures/blocks/steps.json';
import travelTimeline from '@hominem/chat/fixtures/blocks/travel-timeline.json';
import unknownType from '@hominem/chat/fixtures/blocks/unknown-type.json';
import type { Meta, StoryObj } from '@storybook/react-native';
import { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';

import { BlockView } from '~/components/blocks/BlockView';
import { useStyles } from '~/components/theme';

const meta = { title: 'Chat/Blocks' } satisfies Meta;
export default meta;

/** Storybook's own panel covers the bottom of the canvas, so leave room to scroll past it. */
const PANEL_CLEARANCE = 120;

function Canvas({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView
      contentContainerStyle={{ gap: 12, paddingBottom: PANEL_CLEARANCE, paddingTop: 48 }}
      keyboardShouldPersistTaps="handled"
      style={{ alignSelf: 'stretch' }}
    >
      {children}
    </ScrollView>
  );
}

const story = (input: unknown): StoryObj => ({
  render: () => (
    <Canvas>
      <BlockView input={input} />
    </Canvas>
  ),
});

export const Groceries = story(groceries);
export const LongLabels = story(longLabels);
export const SpendingChart = story(spendingChart);
export const MonthlyStats = story(monthlyStats);
export const TravelTimeline = story(travelTimeline);
export const Steps = story(steps);
export const Empty = story(empty);
export const UnknownType = story(unknownType);

function parseJson(text: string): { value: unknown } | null {
  try {
    return { value: JSON.parse(text) };
  } catch {
    return null;
  }
}

function PasteJson() {
  const styles = useStyles((theme) => ({
    input: {
      ...theme.textVariants.footnote,
      borderColor: theme.colors.border,
      borderRadius: theme.borderRadii.lg,
      borderWidth: 1,
      color: theme.colors.foreground,
      maxHeight: 220,
      minHeight: 120,
      padding: 12,
    },
    note: { ...theme.textVariants.footnote, color: theme.colors.mutedForeground },
  }));
  const [text, setText] = useState(() => JSON.stringify(groceries, null, 2));
  const parsed = parseJson(text);

  return (
    <Canvas>
      <TextInput
        accessibilityLabel="Block JSON"
        autoCapitalize="none"
        autoCorrect={false}
        multiline
        onChangeText={setText}
        smartInsertDelete={false}
        spellCheck={false}
        style={styles.input}
        testID="block-json-input"
        value={text}
      />
      <View>
        {parsed ? (
          <BlockView input={parsed.value} />
        ) : (
          <Text style={styles.note}>Not valid JSON yet.</Text>
        )}
      </View>
    </Canvas>
  );
}

export const PasteYourOwn: StoryObj = { render: () => <PasteJson /> };
