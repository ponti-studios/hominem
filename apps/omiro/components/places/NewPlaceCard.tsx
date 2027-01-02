import { NativeList, NativeListRow } from '@ponti-studios/ui/native';
import { randomUUID } from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Alert, Keyboard, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import { ControlRow } from '~/components/ui/control-row';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { InputRow, RowGroup } from '~/components/ui/screen-kit';
import type { MapCoordinate } from '~/modules/omiro-maps';
import type { MapRegion } from '~/services/location/apple-maps';
import { usePlaceSearch } from '~/services/places/use-place-search';
import { useSavePlace } from '~/services/places/use-places';

const SUGGESTIONS = 4;

interface NewPlaceCardProps {
  /** Where the phone is, once the map has been asked to show it. */
  here: MapCoordinate | null;
  initialName: string;
  onClose: () => void;
  onLocate: () => void;
  /** Shows where the place will go, or takes that pin away. */
  onPin: (coordinate: MapCoordinate | null) => void;
  onSaved: (id: string, coordinate: MapCoordinate | null) => void;
  readRegion: () => MapRegion;
}

/** A place Apple does not know: a name, and where it is by address or by standing there. */
export function NewPlaceCard({
  here,
  initialName,
  onClose,
  onLocate,
  onPin,
  onSaved,
  readRegion,
}: NewPlaceCardProps) {
  const { colors } = useAppTheme();
  const { bottom } = useSafeAreaInsets();
  const savePlace = useSavePlace();
  // Saving again after a lost reply updates the place instead of adding it twice.
  const [sourceId] = useState(() => `manual-${randomUUID()}`);
  const [name, setName] = useState(initialName);
  const [address, setAddress] = useState('');
  const [picked, setPicked] = useState<MapCoordinate | null>(null);
  const [isHere, setIsHere] = useState(false);
  const coordinate = isHere ? here : picked;
  const placed = isHere || picked !== null;
  const search = usePlaceSearch(placed ? '' : address, readRegion);
  const styles = useStyles((theme) => ({
    fill: { flex: 1 },
    header: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 12,
      paddingBottom: 12,
      paddingHorizontal: 20,
    },
    heading: { flex: 1 },
    close: { backgroundColor: theme.colors.secondary, borderRadius: theme.borderRadii.pill },
    content: { gap: 16, paddingHorizontal: 16 },
  }));

  function save() {
    savePlace.mutate(
      {
        googleMapsId: sourceId,
        name: name.trim(),
        address: address.trim() || null,
        latitude: coordinate?.latitude ?? null,
        longitude: coordinate?.longitude ?? null,
      },
      {
        onSuccess: (place) => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          onSaved(place.id, coordinate);
        },
        onError: () => Alert.alert('Could not save this place'),
      },
    );
  }

  function unplace() {
    setIsHere(false);
    setPicked(null);
    onPin(null);
  }

  return (
    <View style={styles.fill} testID="new-place-card">
      <View style={styles.header}>
        <AppText accessibilityRole="header" style={styles.heading} variant="title2">
          New place
        </AppText>
        <Button
          disabled={!name.trim() || (isHere && !here)}
          label="Save"
          loading={savePlace.isPending}
          onPress={save}
          size="sm"
          testID="new-place-save"
        />
        <IconButton
          accessibilityLabel="Close"
          onPress={onClose}
          style={styles.close}
          testID="new-place-close"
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
        <RowGroup>
          <InputRow
            label="Name"
            maxLength={300}
            onChangeText={setName}
            testID="new-place-name"
            value={name}
          />
          <InputRow
            autoCorrect={false}
            label="Address"
            onChangeText={setAddress}
            testID="new-place-address"
            value={address}
          />
        </RowGroup>
        {placed ? (
          <NativeList>
            <ControlRow title={isHere ? 'My location' : 'On the map'}>
              <IconButton
                accessibilityLabel="Remove from the map"
                onPress={unplace}
                testID="new-place-unpin"
                variant="plain"
              >
                <AppIcon name="xmark" size={16} tintColor={colors.mutedForeground} />
              </IconButton>
            </ControlRow>
          </NativeList>
        ) : (
          <NativeList accessibilityLabel="Where">
            {search.results.slice(0, SUGGESTIONS).map((place, index) => (
              <NativeListRow
                accessibilityLabel={[place.title, place.subtitle].filter(Boolean).join(', ')}
                key={place.id}
                leading=<AppIcon
                  name="mappin.and.ellipse"
                  size={18}
                  tintColor={colors.mutedForeground}
                />
                onPress={() => {
                  Keyboard.dismiss();
                  const next = { latitude: place.latitude, longitude: place.longitude };
                  setAddress(place.address || place.title);
                  setPicked(next);
                  onPin(next);
                }}
                showDivider={index > 0}
                subtitle={place.subtitle || undefined}
                testID={`new-place-suggestion-${index}`}
                title={place.title}
              />
            ))}
            <NativeListRow
              leading=<AppIcon name="location" size={18} tintColor={colors.mutedForeground} />
              onPress={() => {
                setIsHere(true);
                onLocate();
              }}
              showDivider={search.results.length > 0}
              testID="new-place-here"
              title="My location"
            />
          </NativeList>
        )}
      </ScrollView>
    </View>
  );
}
