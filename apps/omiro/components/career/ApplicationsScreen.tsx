import { FlashList } from '@shopify/flash-list';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import { Chip } from '~/components/ui/chip';
import { ControlRow } from '~/components/ui/control-row';
import { EmptyState } from '~/components/ui/EmptyState';
import { FadeScrollRow } from '~/components/ui/fade-scroll-row';
import { HeaderAction, ScreenStatus } from '~/components/ui/screen-kit';
import { TextField } from '~/components/ui/text-field';
import { usePullToRefresh } from '~/hooks/use-pull-to-refresh';
import {
  APPLICATION_STATUSES,
  type ApplicationListItem,
  type ApplicationStatus,
} from '~/services/career/applications-schema';
import { useApplications, useUpdateApplication } from '~/services/career/use-applications';
import {
  CAREER_NEW_APPLICATION_ROUTE,
  getCareerApplicationRoute,
} from '~/services/navigation/routes';

import { formatDay, STATUS_LABELS } from './application-format';
import { StatusPill } from './StatusPill';

function ApplicationRow({
  application,
  first,
  last,
}: {
  application: ApplicationListItem;
  first: boolean;
  last: boolean;
}) {
  const router = useRouter();
  const update = useUpdateApplication(application.id);
  const styles = useStyles((theme) => ({
    row: {
      backgroundColor: theme.colors.card,
      borderCurve: 'continuous',
      overflow: 'hidden',
    },
    first: {
      borderTopLeftRadius: theme.borderRadii.lg,
      borderTopRightRadius: theme.borderRadii.lg,
    },
    last: {
      borderBottomLeftRadius: theme.borderRadii.lg,
      borderBottomRightRadius: theme.borderRadii.lg,
    },
  }));
  const subtitle = [
    // A wishlist company saved without a role carries its own name as the title.
    application.title === application.company ? null : application.title,
    application.appliedAt ? formatDay(application.appliedAt) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={[styles.row, first ? styles.first : null, last ? styles.last : null]}>
      <ControlRow
        divider={!first}
        onPress={() => router.push(getCareerApplicationRoute(application.id))}
        subtitle={subtitle || undefined}
        testID={`application-row-${application.id}`}
        title={application.company}
      >
        <StatusPill
          busy={update.isPending}
          onChange={(status) =>
            update.mutate({ status }, { onError: () => Alert.alert('Could not change the status') })
          }
          status={
            update.isPending ? (update.variables.status ?? application.status) : application.status
          }
          testID={`application-status-${application.id}`}
        />
      </ControlRow>
    </View>
  );
}

function ListHeader({
  onQueryChange,
  onStatusChange,
  query,
  status,
}: {
  onQueryChange: (query: string) => void;
  onStatusChange: (status: ApplicationStatus | null) => void;
  query: string;
  status: ApplicationStatus | null;
}) {
  const styles = useStyles((theme) => ({
    header: { gap: 12, paddingBottom: 14 },
    search: {
      backgroundColor: theme.colors.secondary,
      borderRadius: theme.borderRadii.pill,
      minHeight: 48,
    },
  }));
  return (
    <View style={styles.header}>
      <TextField
        accessibilityLabel="Search applications"
        autoCorrect={false}
        clearButtonMode="while-editing"
        focusBorder={false}
        onChangeText={onQueryChange}
        placeholder="Search"
        returnKeyType="search"
        style={styles.search}
        testID="applications-search"
        value={query}
      />
      <FadeScrollRow>
        <Chip
          label="All"
          onPress={() => onStatusChange(null)}
          testID="applications-filter-all"
          tone={status === null ? 'selected' : 'tonal'}
        />
        {APPLICATION_STATUSES.map((option) => (
          <Chip
            key={option}
            label={STATUS_LABELS[option]}
            onPress={() => onStatusChange(option)}
            testID={`applications-filter-${option.toLowerCase()}`}
            tone={status === option ? 'selected' : 'tonal'}
          />
        ))}
      </FadeScrollRow>
    </View>
  );
}

export function ApplicationsScreen() {
  const router = useRouter();
  const { mutedForeground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    content: { paddingBottom: 40, paddingHorizontal: theme.spacing['2xl'], paddingTop: 8 },
    footer: { paddingVertical: 16 },
  }));
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<ApplicationStatus | null>(null);
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isError,
    isFetchingNextPage,
    isFetchNextPageError,
    isPending,
    refetch,
  } = useApplications(status);
  const pull = usePullToRefresh(refetch);

  const needle = query.trim().toLowerCase();
  const all = data?.pages.flatMap((page) => page.applications) ?? [];
  const applications = needle
    ? all.filter(({ company, title }) =>
        [company, title].some((text) => text.toLowerCase().includes(needle)),
      )
    : all;

  // The API cannot search, so a search reads every page before it can say nothing matches.
  const searchingOn = Boolean(needle) && hasNextPage && !isFetchNextPageError;
  useEffect(() => {
    if (searchingOn && !isFetchingNextPage) {
      void fetchNextPage();
    }
  }, [fetchNextPage, isFetchingNextPage, searchingOn]);

  const add = () => router.push(CAREER_NEW_APPLICATION_ROUTE);
  const empty = () => {
    if (searchingOn || isFetchNextPageError) {
      return null;
    }
    if (isPending || isError) {
      return (
        <ScreenStatus
          error={isError}
          onRetry={() => {
            void refetch();
          }}
          title="Applications unavailable"
        />
      );
    }
    return needle || status ? (
      <AppText textAlign="center" tone="mutedForeground">
        No matches
      </AppText>
    ) : (
      <EmptyState
        action={{ label: 'Add', onPress: add }}
        icon="briefcase"
        title="No applications"
      />
    );
  };

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderAction label="Add application" onPress={add} testID="application-new" />
          ),
        }}
      />
      <FlashList
        contentContainerStyle={styles.content}
        contentInsetAdjustmentBehavior="automatic"
        data={applications}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        keyExtractor={(application) => application.id}
        ListEmptyComponent={empty()}
        ListFooterComponent={
          isFetchingNextPage || isFetchNextPageError ? (
            <View style={styles.footer}>
              {isFetchingNextPage ? (
                <ActivityIndicator color={mutedForeground} />
              ) : (
                <Button
                  label="Try again"
                  onPress={() => {
                    void fetchNextPage();
                  }}
                  size="sm"
                  testID="applications-more-retry"
                  variant="secondary"
                />
              )}
            </View>
          ) : null
        }
        ListHeaderComponent=<ListHeader
          onQueryChange={setQuery}
          onStatusChange={setStatus}
          query={query}
          status={status}
        />
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) {
            void fetchNextPage();
          }
        }}
        refreshControl=<RefreshControl {...pull} tintColor={mutedForeground} />
        renderItem={({ index, item }) => (
          <ApplicationRow
            application={item}
            first={index === 0}
            // A recycled row would carry its pending status change over to another application.
            key={item.id}
            last={index === applications.length - 1}
          />
        )}
        showsVerticalScrollIndicator={false}
        testID="applications-screen"
      />
    </>
  );
}
