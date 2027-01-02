import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useStyles } from '~/components/theme';
import { EmptyState } from '~/components/ui/EmptyState';
import { ScreenStatus } from '~/components/ui/screen-kit';
import type { Application } from '~/services/career/applications-schema';
import { useApplication } from '~/services/career/use-applications';

/** Loads the application in the route, and stands in for it until there is one to show. */
export function ApplicationGate({
  children,
}: {
  children: (application: Application, refetch: () => Promise<unknown>) => ReactNode;
}) {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { data, isError, isPending, refetch } = useApplication(id);
  const styles = useStyles(() => ({ fill: { flex: 1, justifyContent: 'center' } }));
  if (data) {
    return children(data, refetch);
  }
  return (
    <View style={styles.fill}>
      {isPending || isError ? (
        <ScreenStatus
          error={isError}
          onRetry={() => {
            void refetch();
          }}
          title="Application unavailable"
        />
      ) : (
        <EmptyState
          action={{ label: 'Back', onPress: () => router.back() }}
          icon="briefcase"
          title="Application not found"
        />
      )}
    </View>
  );
}
