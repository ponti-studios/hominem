import { useRouter } from 'expo-router';

import { AppScreen, GroupRow, Hero, RowGroup, ScreenStatus } from '~/components/ui/screen-kit';
import { getFindingRoute } from '~/services/navigation/routes';
import { useSuggestions } from '~/services/proactivity/use-suggestions';

import { HandledRow } from './HandledRow';
import { buildSuggestions, checkedLabel, findingStatus } from './suggestions-model';

/** Everything the latest check came to, including what was handled and what is on track. */
export function FindingsScreen() {
  const router = useRouter();
  const { data, isError, isRefetching, refetch } = useSuggestions();
  const refresh = () => {
    void refetch();
  };

  if (!data) {
    return (
      <AppScreen testID="findings-screen">
        <ScreenStatus error={isError} onRetry={refresh} title="Findings unavailable" />
      </AppScreen>
    );
  }

  const { checkedAt, findings, handled, paused } = buildSuggestions(data);
  const rest = findings.filter((finding) => finding.action === null);
  const open = (goalId: string) => router.push(getFindingRoute(goalId));
  return (
    <AppScreen onRefresh={refresh} refreshing={isRefetching} testID="findings-screen">
      <Hero
        muted={!checkedAt}
        overline="Latest check"
        sub={checkedAt ? checkedLabel(checkedAt) : undefined}
        value={
          checkedAt
            ? `${findings.length} ${findings.length === 1 ? 'goal' : 'goals'}`
            : 'Not checked yet'
        }
      />
      <RowGroup title={handled.length > 0 ? 'Handled' : undefined}>
        {handled.flatMap((finding) =>
          finding.action ? (
            <HandledRow
              action={finding.action}
              goalTitle={finding.goalTitle}
              key={finding.action.id}
              onPress={() => open(finding.goalId)}
            />
          ) : (
            []
          ),
        )}
      </RowGroup>
      <RowGroup title={rest.length > 0 ? 'Goals' : undefined}>
        {rest.map((finding) => (
          <GroupRow
            accessibilityLabel={`${finding.goalTitle}, ${findingStatus(finding)}`}
            key={finding.goalId}
            onPress={() => open(finding.goalId)}
            subtitle={findingStatus(finding)}
            testID={`finding-row-${finding.goalId}`}
            title={finding.goalTitle}
            trailingIcon="chevron"
          />
        ))}
      </RowGroup>
      <RowGroup title={paused.length > 0 ? 'Paused' : undefined}>
        {paused.map((goal) => (
          <GroupRow key={goal.id} muted title={goal.title} />
        ))}
      </RowGroup>
    </AppScreen>
  );
}
