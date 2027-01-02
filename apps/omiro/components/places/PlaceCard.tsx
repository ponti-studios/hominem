import type { PlaceDetailOutput } from '@hominem/rpc/types';
import { NativeList, NativeListRow } from '@ponti-studios/ui/native';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { confirmRemoval } from '~/components/ui/prompts';
import { LookAround, type MapCoordinate } from '~/modules/omiro-maps';
import type { PlaceLists } from '~/services/places/places-schema';
import {
  useDeletePlace,
  useRemoveFromList,
  useSavePlace,
  useSetPlaceInList,
} from '~/services/places/use-places';

import { ActionTile } from './ActionTile';
import { formatRating, phoneUrl, placePhotoUrl, webUrl } from './places-format';
import type { MapPlace } from './places-model';
import { PlaceVisits } from './PlaceVisits';

function openUrl(url: string) {
  void Linking.openURL(url).catch(() => Alert.alert('Could not open this link'));
}

function directionsUrl({ address, coordinate, name }: MapPlace) {
  const target = coordinate
    ? `${coordinate.latitude},${coordinate.longitude}`
    : [name, address].filter(Boolean).join(' ');
  return `https://maps.apple.com/?daddr=${encodeURIComponent(target)}`;
}

function Hero({
  coordinate,
  name,
  photo,
}: {
  coordinate: MapCoordinate | null;
  name: string;
  photo: string | null;
}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const [lookAround, setLookAround] = useState(false);
  const styles = useStyles((theme) => ({
    hero: {
      backgroundColor: theme.colors.secondary,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.xl,
      height: 170,
      overflow: 'hidden',
      width: '100%',
    },
    // Kept mounted but out of the layout: the view itself finds out whether Apple has imagery.
    checking: { height: 1, opacity: 0, position: 'absolute', width: '100%' },
  }));
  if (photo && !photoFailed) {
    return (
      <Image
        accessibilityLabel={`Photo of ${name}`}
        contentFit="cover"
        onError={() => setPhotoFailed(true)}
        source={{ uri: photo }}
        style={styles.hero}
        testID="place-photo"
      />
    );
  }
  return coordinate ? (
    <LookAround
      coordinate={coordinate}
      onAvailability={(event) => setLookAround(event.nativeEvent.available)}
      style={lookAround ? styles.hero : styles.checking}
      testID="place-look-around"
    />
  ) : null;
}

interface PlaceCardProps {
  /** False for a place someone else saved to a shared list. */
  canEdit: boolean;
  detail: PlaceDetailOutput | undefined;
  distance: string | null;
  lists: PlaceLists;
  onAsk: () => void;
  onClose: () => void;
  onCreateList: () => void;
  onExpand: () => void;
  onRemoved: () => void;
  onSaved: (id: string) => void;
  place: MapPlace;
}

export function PlaceCard({
  canEdit,
  detail,
  distance,
  lists,
  onAsk,
  onClose,
  onCreateList,
  onExpand,
  onRemoved,
  onSaved,
  place,
}: PlaceCardProps) {
  const { colors } = useAppTheme();
  const { bottom } = useSafeAreaInsets();
  const savePlace = useSavePlace();
  const deletePlace = useDeletePlace();
  const setInList = useSetPlaceInList();
  const removeFromList = useRemoveFromList();
  const styles = useStyles((theme) => ({
    fill: { flex: 1 },
    header: {
      alignItems: 'flex-start',
      flexDirection: 'row',
      gap: 12,
      paddingBottom: 12,
      paddingHorizontal: 20,
    },
    heading: { flex: 1, gap: 2, minWidth: 0 },
    meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    close: { backgroundColor: theme.colors.secondary, borderRadius: theme.borderRadii.pill },
    content: { gap: 16, paddingHorizontal: 16 },
    actions: { flexDirection: 'row', gap: 8 },
    description: { paddingHorizontal: 6 },
  }));

  const { savedId, saveInput } = place;
  const phone = (detail?.phoneNumber ?? saveInput?.phoneNumber)?.trim();
  const website = webUrl(detail?.websiteUri ?? saveInput?.websiteUri);
  const hours = detail?.openingHours?.trim();
  const description = detail?.description?.trim();
  const meta = [place.category, distance].filter(Boolean).join(' · ');
  const pendingListId = setInList.isPending ? setInList.variables.listId : null;

  // Anyone who can change a list can take a place out of it, whoever saved that place.
  const sharedIn =
    savedId && !canEdit
      ? lists.filter(
          (list) => list.hasAccess && list.places.some((item) => item.placeId === savedId),
        )
      : [];

  function save() {
    if (!saveInput) {
      return;
    }
    savePlace.mutate(saveInput, {
      onSuccess: (saved) => {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        onSaved(saved.id);
      },
      onError: () => Alert.alert('Could not save this place'),
    });
  }

  const confirmRemove = (id: string) =>
    confirmRemoval(
      `Remove ${place.name}?`,
      () =>
        deletePlace.mutate(id, {
          onSuccess: onRemoved,
          onError: () => Alert.alert('Could not remove this place'),
        }),
      { message: 'It also leaves every list it is in.' },
    );

  return (
    <View style={styles.fill} testID="place-card">
      <View style={styles.header}>
        <View style={styles.heading}>
          <AppText
            accessibilityRole="header"
            numberOfLines={2}
            testID="place-name"
            variant="title2"
          >
            {place.name}
          </AppText>
          <View style={styles.meta}>
            {place.rating === null ? null : (
              <AppText numeric tone="mutedForeground" variant="subhead">
                {formatRating(place.rating)}
              </AppText>
            )}
            {meta ? (
              <AppText tone="mutedForeground" variant="subhead">
                {meta}
              </AppText>
            ) : null}
          </View>
        </View>
        <IconButton
          accessibilityLabel="Close"
          onPress={onClose}
          style={styles.close}
          testID="place-close"
          variant="plain"
        >
          <AppIcon name="xmark" size={16} tintColor={colors.mutedForeground} />
        </IconButton>
      </View>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        style={styles.fill}
      >
        <View style={styles.actions}>
          {saveInput ? (
            <ActionTile
              disabled={savePlace.isPending}
              icon="bookmark"
              label="Save"
              onPress={save}
              primary
              testID="place-save"
            />
          ) : null}
          <ActionTile
            icon="arrow.triangle.turn.up.right.diamond"
            label="Go"
            onPress={() => openUrl(directionsUrl(place))}
            primary={!saveInput}
            testID="place-directions"
          />
          {phone ? (
            <ActionTile
              icon="phone"
              label="Call"
              onPress={() => openUrl(phoneUrl(phone))}
              testID="place-call"
            />
          ) : null}
          {website ? (
            <ActionTile
              icon="globe"
              label="Website"
              onPress={() => openUrl(website)}
              testID="place-website"
            />
          ) : null}
          <ActionTile icon="sparkles" label="Ask" onPress={onAsk} testID="place-ask" />
        </View>
        <Hero
          coordinate={place.coordinate}
          key={place.id}
          name={place.name}
          photo={detail ? placePhotoUrl(detail) : null}
        />
        {description ? (
          <AppText style={styles.description} tone="mutedForeground">
            {description}
          </AppText>
        ) : null}
        {savedId ? (
          <PlaceVisits
            canLog={canEdit}
            onExpand={onExpand}
            placeId={savedId}
            placeName={place.name}
          />
        ) : null}
        {savedId && canEdit ? (
          <NativeList accessibilityLabel="Lists" testID="place-lists">
            {lists.map((list, index) => {
              const included = list.places.some((item) => item.placeId === savedId);
              return (
                <NativeListRow
                  accessibilityLabel={`${list.name}, ${included ? 'added' : 'not added'}`}
                  disabled={pendingListId === list.id}
                  key={list.id}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    setInList.mutate(
                      { included: !included, listId: list.id, placeId: savedId },
                      { onError: () => Alert.alert('Could not update this list') },
                    );
                  }}
                  showDivider={index > 0}
                  testID={`place-list-${list.id}`}
                  title={list.name}
                  trailing={
                    included ? (
                      <AppIcon name="checkmark" size={18} tintColor={colors.primary} />
                    ) : undefined
                  }
                />
              );
            })}
            <NativeListRow
              leading=<AppIcon name="plus" size={18} tintColor={colors.mutedForeground} />
              onPress={onCreateList}
              showDivider={lists.length > 0}
              testID="place-new-list"
              title="New list"
            />
          </NativeList>
        ) : null}
        {savedId && sharedIn.length > 0 ? (
          <NativeList accessibilityLabel="Lists" testID="place-shared-lists">
            {sharedIn.map((list, index) => (
              <NativeListRow
                disabled={removeFromList.isPending}
                key={list.id}
                leading=<AppIcon name="trash" size={18} tintColor={colors.destructiveText} />
                onPress={() =>
                  confirmRemoval(`Remove ${place.name} from ${list.name}?`, () =>
                    removeFromList.mutate(
                      { listId: list.id, placeId: savedId },
                      {
                        onSuccess: onRemoved,
                        onError: () => Alert.alert('Could not update this list'),
                      },
                    ),
                  )
                }
                showDivider={index > 0}
                testID={`place-remove-from-${list.id}`}
                title={`Remove from ${list.name}`}
              />
            ))}
          </NativeList>
        ) : null}
        {place.address || hours ? (
          <NativeList accessibilityLabel="Details" testID="place-details">
            {place.address ? (
              <NativeListRow
                accessibilityLabel={`Address, ${place.address}`}
                leading=<AppIcon
                  name="mappin.and.ellipse"
                  size={18}
                  tintColor={colors.mutedForeground}
                />
                title={place.address}
              />
            ) : null}
            {hours ? (
              <NativeListRow
                accessibilityLabel={`Hours, ${hours}`}
                leading=<AppIcon name="clock" size={18} tintColor={colors.mutedForeground} />
                showDivider={Boolean(place.address)}
                title={hours}
              />
            ) : null}
          </NativeList>
        ) : null}
        {savedId && canEdit ? (
          <NativeList>
            <NativeListRow
              disabled={deletePlace.isPending}
              leading=<AppIcon name="trash" size={18} tintColor={colors.destructiveText} />
              onPress={() => confirmRemove(savedId)}
              testID="place-remove"
              title="Remove place"
            />
          </NativeList>
        ) : null}
      </ScrollView>
    </View>
  );
}
