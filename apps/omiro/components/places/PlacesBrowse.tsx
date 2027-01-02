import { NativeList, NativeListRow } from '@ponti-studios/ui/native';
import { ActivityIndicator, Keyboard, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import { Chip } from '~/components/ui/chip';
import { FadeScrollRow } from '~/components/ui/fade-scroll-row';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { TextField } from '~/components/ui/text-field';
import type { PlaceLists } from '~/services/places/places-schema';

import { formatRating } from './places-format';
import type { MapPlace } from './places-model';
import { ReceivedInvites } from './ReceivedInvites';

interface PlacesBrowseProps {
  distanceTo: (place: MapPlace) => string | null;
  found: MapPlace[];
  isError: boolean;
  isPending: boolean;
  isSearchError: boolean;
  inviteToken?: string;
  isSearching: boolean;
  listId: string | null;
  lists: PlaceLists;
  onAdd: () => void;
  onCreateList: () => void;
  onManageList: () => void;
  onOpen: (place: MapPlace) => void;
  onQueryChange: (query: string) => void;
  onRetry: () => void;
  onRetrySearch: () => void;
  onSearchFocus: () => void;
  onSearchSubmit: () => void;
  onSelectList: (listId: string | null) => void;
  onShowVisits: () => void;
  places: MapPlace[];
  query: string;
}

function PlaceRows({
  distanceTo,
  label,
  onOpen,
  places,
}: {
  distanceTo: PlacesBrowseProps['distanceTo'];
  label: string;
  onOpen: PlacesBrowseProps['onOpen'];
  places: MapPlace[];
}) {
  const { mutedForeground, primary } = useAppTheme().colors;
  return (
    <NativeList accessibilityLabel={label}>
      {places.map((place, index) => {
        const rating = place.rating === null ? null : formatRating(place.rating);
        const subtitle = [
          distanceTo(place),
          // What it is says more than a postal address, but search needs the address to tell
          // branches of one chain apart.
          place.savedId ? (place.category ?? place.address) : place.address,
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <NativeListRow
            accessibilityLabel={[place.name, subtitle, rating].filter(Boolean).join(', ')}
            key={place.id}
            leading=<AppIcon
              name={place.savedId ? 'bookmark' : 'mappin.and.ellipse'}
              size={18}
              tintColor={place.savedId ? primary : mutedForeground}
            />
            onPress={() => {
              Keyboard.dismiss();
              onOpen(place);
            }}
            showDivider={index > 0}
            subtitle={subtitle || undefined}
            testID={`place-row-${place.id}`}
            title={place.name}
            trailing={rating ? <AppText variant="numeric">{rating}</AppText> : undefined}
          />
        );
      })}
    </NativeList>
  );
}

export function PlacesBrowse({
  distanceTo,
  found,
  isError,
  isPending,
  isSearchError,
  inviteToken,
  isSearching,
  listId,
  lists,
  onAdd,
  onCreateList,
  onManageList,
  onOpen,
  onQueryChange,
  onRetry,
  onRetrySearch,
  onSearchFocus,
  onSearchSubmit,
  onSelectList,
  onShowVisits,
  places,
  query,
}: PlacesBrowseProps) {
  const { mutedForeground } = useAppTheme().colors;
  const { bottom } = useSafeAreaInsets();
  const styles = useStyles((theme) => ({
    search: { justifyContent: 'center', paddingHorizontal: 16 },
    searchIcon: { left: 30, position: 'absolute', zIndex: 1 },
    input: {
      backgroundColor: theme.colors.secondary,
      borderRadius: theme.borderRadii.pill,
      minHeight: 48,
      paddingLeft: 42,
      paddingRight: 44,
    },
    clear: { position: 'absolute', right: 24 },
    chips: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 14,
    },
    manage: { backgroundColor: theme.colors.secondary, borderRadius: theme.borderRadii.pill },
    fill: { flex: 1 },
    content: { gap: 18, paddingHorizontal: 16 },
    section: { gap: 8 },
    heading: { paddingHorizontal: 6 },
    center: { alignItems: 'center', gap: 12, paddingVertical: 24 },
  }));
  const searching = query.trim().length > 0;
  const empty = searching ? 'No matches' : listId ? 'Nothing in this list yet' : 'No saved places';

  return (
    <View style={styles.fill} testID="places-browse">
      <View style={styles.search}>
        <View pointerEvents="none" style={styles.searchIcon}>
          <AppIcon name="magnifyingglass" size={18} tintColor={mutedForeground} />
        </View>
        <TextField
          accessibilityLabel="Search places"
          autoCorrect={false}
          focusBorder={false}
          onChangeText={onQueryChange}
          onFocus={onSearchFocus}
          onSubmitEditing={onSearchSubmit}
          placeholder="Search places"
          returnKeyType="search"
          style={styles.input}
          testID="places-search"
          value={query}
        />
        {searching ? (
          <IconButton
            accessibilityLabel="Clear search"
            onPress={() => onQueryChange('')}
            style={styles.clear}
            testID="places-search-clear"
            variant="plain"
          >
            <AppIcon name="xmark.circle.fill" size={18} tintColor={mutedForeground} />
          </IconButton>
        ) : null}
      </View>
      {searching ? (
        <View style={styles.chips} />
      ) : (
        <View style={styles.chips}>
          <View style={styles.fill}>
            <FadeScrollRow>
              <Chip
                label="All"
                onPress={() => onSelectList(null)}
                testID="places-list-all"
                tone={listId === null ? 'selected' : 'tonal'}
              />
              {lists.map((list) => (
                <Chip
                  icon={list.users.length > 0 ? 'person.2' : undefined}
                  key={list.id}
                  label={list.name}
                  onPress={() => onSelectList(list.id)}
                  testID={`places-list-${list.id}`}
                  tone={listId === list.id ? 'selected' : 'tonal'}
                />
              ))}
              <Chip icon="plus" label="New list" onPress={onCreateList} testID="places-new-list" />
            </FadeScrollRow>
          </View>
          {listId ? (
            <IconButton
              accessibilityLabel="List options"
              onPress={onManageList}
              style={styles.manage}
              testID="places-list-options"
              variant="plain"
            >
              <AppIcon name="ellipsis" size={18} />
            </IconButton>
          ) : (
            <IconButton
              accessibilityLabel="Visits"
              onPress={onShowVisits}
              style={styles.manage}
              testID="places-visits"
              variant="plain"
            >
              <AppIcon name="clock" size={18} />
            </IconButton>
          )}
        </View>
      )}
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        style={styles.fill}
      >
        {searching || listId ? null : (
          <ReceivedInvites linkedToken={inviteToken} onJoined={onSelectList} />
        )}
        {isPending && !searching ? <ActivityIndicator color={mutedForeground} /> : null}
        {isError ? (
          <View style={styles.center}>
            <AppText tone="mutedForeground">Saved places unavailable</AppText>
            <Button label="Try again" onPress={onRetry} size="sm" variant="secondary" />
          </View>
        ) : null}
        {places.length > 0 ? (
          <View style={styles.section}>
            {searching ? (
              <AppText accessibilityRole="header" style={styles.heading} variant="headline">
                Saved
              </AppText>
            ) : null}
            <PlaceRows
              distanceTo={distanceTo}
              label="Saved places"
              onOpen={onOpen}
              places={places}
            />
          </View>
        ) : null}
        {found.length > 0 ? (
          <View style={styles.section}>
            <AppText accessibilityRole="header" style={styles.heading} variant="headline">
              On the map
            </AppText>
            <PlaceRows
              distanceTo={distanceTo}
              label="Found places"
              onOpen={onOpen}
              places={found}
            />
          </View>
        ) : null}
        {isSearching ? <ActivityIndicator color={mutedForeground} /> : null}
        {isSearchError ? (
          <View style={styles.center}>
            <AppText tone="mutedForeground">Search unavailable</AppText>
            <Button label="Try again" onPress={onRetrySearch} size="sm" variant="secondary" />
          </View>
        ) : null}
        {places.length + found.length === 0 &&
        !isError &&
        !isSearching &&
        !isSearchError &&
        (searching || !isPending) ? (
          <AppText textAlign="center" tone="mutedForeground">
            {empty}
          </AppText>
        ) : null}
        {searching && !isSearching ? (
          <NativeList>
            <NativeListRow
              leading=<AppIcon name="plus" size={18} tintColor={mutedForeground} />
              onPress={() => {
                Keyboard.dismiss();
                onAdd();
              }}
              testID="places-add"
              title={`Add “${query.trim()}”`}
            />
          </NativeList>
        ) : null}
      </ScrollView>
    </View>
  );
}
