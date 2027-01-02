import { useRouter } from 'expo-router';

import { AppScreen, RowGroup, ScreenStatus } from '~/components/ui/screen-kit';
import { useSuggestions } from '~/services/proactivity/use-suggestions';

import { HandledRow } from './HandledRow';
import { SuggestionCard } from './SuggestionCard';
import { buildSuggestions } from './suggestions-model';

export function FindingScreen({ goalId }: { goalId: string }) {
  const router = useRouter();
  const { data, isError, isRefetching, refetch } = useSuggestions();
  const finding =
    data && buildSuggestions(data).findings.find((candidate) => candidate.goalId === goalId);
  const refresh = () => {
    void refetch();
  };
  return (
    <AppScreen onRefresh={refresh} refreshing={isRefetching} testID="finding-screen">
      {finding ? (
        <>
          <SuggestionCard
            finding={finding}
            key={`${finding.triggerId}:${goalId}`}
            onAnswered={() => router.back()}
          />
          {finding.action ? (
            <RowGroup>
              <HandledRow action={finding.action} goalTitle={finding.goalTitle} />
            </RowGroup>
          ) : null}
        </>
      ) : (
        // A newer check can leave a goal out, so a loaded list without it is a failure too.
        <ScreenStatus
          error={isError || data !== undefined}
          onRetry={refresh}
          title="Goal unavailable"
        />
      )}
    </AppScreen>
  );
}
