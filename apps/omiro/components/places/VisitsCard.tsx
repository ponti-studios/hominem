import type { Visit } from '@hominem/rpc/types';
import { NativeList, NativeListRow } from '@ponti-studios/ui/native';
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { TextField } from '~/components/ui/text-field';
import { VISIT_HISTORY_LIMIT } from '~/services/places/use-places';

import { formatRating, formatVisitDay } from './places-format';
import { visitMonths, type VisitMonth } from './visits-model';

interface VisitsCardProps {
  isError: boolean;
  isPending: boolean;
  onClose: () => void;
  onExpand: () => void;
  onOpen: (place: NonNullable<Visit['place']>) => void;
  onQueryChange: (query: string) => void;
  onRetry: () => void;
  query: string;
  visits: Visit[];
}

function Month({ month, onOpen }: { month: VisitMonth; onOpen: VisitsCardProps['onOpen'] }) {
  const styles = useStyles(() => ({
    section: { gap: 8 },
    heading: { paddingHorizontal: 6 },
  }));
  return (
    <View style={styles.section}>
      <AppText accessibilityRole="header" style={styles.heading} variant="headline">
        {month.label}
      </AppText>
      <NativeList accessibilityLabel={month.label}>
        {month.visits.map((visit, index) => {
          const { place } = visit;
          const own = visit.title?.trim();
          const title = place?.name ?? own ?? 'Visit';
          const subtitle = [
            formatVisitDay(visit.date),
            own === title ? null : own,
            visit.people.length > 0 ? `With ${visit.people.join(', ')}` : null,
          ]
            .filter(Boolean)
            .join(' · ');
          const rating = visit.visitRating === null ? null : formatRating(visit.visitRating);
          return (
            <NativeListRow
              accessibilityLabel={[title, subtitle, rating].filter(Boolean).join(', ')}
              key={visit.id}
              onPress={place ? () => onOpen(place) : undefined}
              showDivider={index > 0}
              subtitle={subtitle}
              testID={`visit-row-${visit.id}`}
              title={title}
              trailing={rating ? <AppText variant="numeric">{rating}</AppText> : undefined}
            />
          );
        })}
      </NativeList>
    </View>
  );
}

/** Everywhere you have logged a visit, newest first. */
export function VisitsCard({
  isError,
  isPending,
  onClose,
  onExpand,
  onOpen,
  onQueryChange,
  onRetry,
  query,
  visits,
}: VisitsCardProps) {
  const { mutedForeground } = useAppTheme().colors;
  const { bottom } = useSafeAreaInsets();
  const months = useMemo(() => visitMonths(visits, query), [query, visits]);
  const styles = useStyles((theme) => ({
    fill: { flex: 1 },
    header: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      justifyContent: 'space-between',
      paddingBottom: 12,
      paddingHorizontal: 20,
    },
    close: { backgroundColor: theme.colors.secondary, borderRadius: theme.borderRadii.pill },
    search: {
      backgroundColor: theme.colors.secondary,
      borderRadius: theme.borderRadii.pill,
      marginBottom: 14,
      marginHorizontal: 16,
      minHeight: 44,
    },
    content: { gap: 18, paddingHorizontal: 16 },
    center: { alignItems: 'center', gap: 12, paddingVertical: 24 },
  }));

  return (
    <View style={styles.fill} testID="visits-card">
      <View style={styles.header}>
        <AppText accessibilityRole="header" variant="title2">
          Visits
        </AppText>
        <IconButton
          accessibilityLabel="Close"
          onPress={onClose}
          style={styles.close}
          testID="visits-close"
          variant="plain"
        >
          <AppIcon name="xmark" size={16} tintColor={mutedForeground} />
        </IconButton>
      </View>
      {visits.length > 0 ? (
        <TextField
          accessibilityLabel="Search visits"
          autoCorrect={false}
          clearButtonMode="while-editing"
          focusBorder={false}
          onChangeText={onQueryChange}
          onFocus={onExpand}
          placeholder="Search visits"
          returnKeyType="search"
          style={styles.search}
          testID="visits-search"
          value={query}
        />
      ) : null}
      <FlatList
        contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}
        data={months}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        keyExtractor={(month) => month.label}
        ListEmptyComponent={
          <View style={styles.center}>
            {isPending ? (
              <ActivityIndicator color={mutedForeground} />
            ) : (
              <AppText tone="mutedForeground">
                {isError ? 'Visits unavailable' : query.trim() ? 'No matches' : 'No visits yet'}
              </AppText>
            )}
            {isError ? (
              <Button
                label="Try again"
                onPress={onRetry}
                size="sm"
                testID="visits-retry"
                variant="secondary"
              />
            ) : null}
          </View>
        }
        ListFooterComponent={
          visits.length === VISIT_HISTORY_LIMIT ? (
            <AppText textAlign="center" tone="mutedForeground" variant="footnote">
              {`Latest ${VISIT_HISTORY_LIMIT}`}
            </AppText>
          ) : undefined
        }
        renderItem={({ item }) => <Month month={item} onOpen={onOpen} />}
        showsVerticalScrollIndicator={false}
        style={styles.fill}
      />
    </View>
  );
}
