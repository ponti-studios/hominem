import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert } from 'react-native';
import Animated from 'react-native-reanimated';

import { useAppTheme } from '~/components/theme';
import { transition } from '~/components/theme/motion';
import { ActionMenu } from '~/components/ui/action-menu';
import { Button } from '~/components/ui/button';
import {
  AppScreen,
  GroupRow,
  HeaderAction,
  Hero,
  RowGroup,
  ScreenStatus,
} from '~/components/ui/screen-kit';
import { FINDINGS_ROUTE, getFindingRoute } from '~/services/navigation/routes';
import { useCheckGoals, useSuggestions } from '~/services/proactivity/use-suggestions';

import { HandledRow } from './HandledRow';
import { SuggestionCard } from './SuggestionCard';
import { buildSuggestions, checkedLabel, type Finding } from './suggestions-model';

/** The next suggestion to answer, with the rest of the stack below it. */
export function SuggestionsScreen() {
  const router = useRouter();
  const { mutedForeground } = useAppTheme().colors;
  const { data, isError, isRefetching, refetch } = useSuggestions();
  const check = useCheckGoals();
  const [menuOpen, setMenuOpen] = useState(false);

  const checkNow = () =>
    check.mutate(undefined, {
      onError: (error) => Alert.alert('Could not check your goals', error.message),
    });
  const refresh = () => {
    void refetch();
  };

  const header = (
    <>
      <Stack.Screen
        options={{
          headerRight: () =>
            check.isPending ? (
              <ActivityIndicator
                accessibilityLabel="Checking your goals"
                color={mutedForeground}
                testID="suggestions-checking"
              />
            ) : (
              <HeaderAction
                icon="ellipsis"
                label="More"
                onPress={() => setMenuOpen(true)}
                testID="suggestions-menu"
              />
            ),
        }}
      />
      <ActionMenu
        onClose={() => setMenuOpen(false)}
        sections={[
          {
            key: 'suggestions',
            items: [
              {
                key: 'check',
                label: 'Check now',
                icon: 'arrow.clockwise',
                onPress: checkNow,
              },
              {
                key: 'findings',
                label: 'Findings',
                icon: 'clock',
                onPress: () => router.push(FINDINGS_ROUTE),
              },
            ],
          },
        ]}
        testID="suggestions-menu-list"
        visible={menuOpen}
      />
    </>
  );

  if (!data) {
    return (
      <AppScreen testID="suggestions-screen">
        {header}
        <ScreenStatus error={isError} onRetry={refresh} title="Suggestions unavailable" />
      </AppScreen>
    );
  }

  const { checkedAt, handled, open, waiting } = buildSuggestions(data);
  const [front, ...next] = open;
  const [latest] = handled;
  const hasGoals = data.goals.length > 0;

  const row = (finding: Finding) => (
    <GroupRow
      accessibilityLabel={`${finding.kind === 'propose' ? finding.summary : finding.goalTitle}, ${finding.kind === 'propose' ? finding.goalTitle : finding.reason}`}
      key={finding.goalId}
      onPress={() => router.push(getFindingRoute(finding.goalId))}
      subtitle={finding.kind === 'propose' ? finding.goalTitle : finding.reason}
      testID={`suggestion-row-${finding.goalId}`}
      title={finding.kind === 'propose' ? finding.summary : finding.goalTitle}
      trailingIcon="chevron"
    />
  );

  return (
    <AppScreen onRefresh={refresh} refreshing={isRefetching} testID="suggestions-screen">
      {header}
      {front ? (
        <Animated.View entering={transition.fadeIn} key={`${front.triggerId}:${front.goalId}`}>
          <SuggestionCard finding={front} />
        </Animated.View>
      ) : (
        <Hero
          muted={!checkedAt}
          overline="Suggestions"
          sub={checkedAt ? checkedLabel(checkedAt) : undefined}
          testID="suggestions-clear"
          value={checkedAt ? 'Nothing needs you' : hasGoals ? 'Not checked yet' : 'No goals yet'}
        />
      )}
      {!checkedAt && hasGoals ? (
        <Button
          label="Check now"
          loading={check.isPending}
          onPress={checkNow}
          testID="suggestions-check"
        />
      ) : null}
      {latest?.action ? (
        <RowGroup testID="suggestions-latest">
          <HandledRow action={latest.action} goalTitle={latest.goalTitle} key={latest.action.id} />
        </RowGroup>
      ) : null}
      <RowGroup title={next.length > 0 ? 'Next' : undefined}>{next.map(row)}</RowGroup>
      <RowGroup title={waiting.length > 0 ? 'Waiting' : undefined}>{waiting.map(row)}</RowGroup>
    </AppScreen>
  );
}
