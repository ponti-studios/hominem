import * as Linking from 'expo-linking';
import { getLocales } from 'expo-localization';
import { useIsFocused, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Keyboard, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { setSideDrawerOpen, useSideDrawerOpen } from '~/components/navigation/side-drawer-store';
import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import AppIcon, { type IconName } from '~/components/ui/icon';
import { PressableScale } from '~/components/ui/pressable-scale';
import { Surface } from '~/components/ui/surface';
import {
  PlacesMap,
  type MapCoordinate,
  type MapFocus,
  type MapRegion,
  type PlacesMapRef,
} from '~/modules/omiro-maps';
import { useAuth } from '~/services/auth/auth-provider';
import { NEW_CHAT_ROUTE } from '~/services/navigation/routes';
import { usePlaceSearch } from '~/services/places/use-place-search';
import {
  useCreatePlaceList,
  usePlace,
  usePlaceLists,
  usePlaces,
  useVisitHistory,
} from '~/services/places/use-places';

import { ListCard } from './ListCard';
import { NewPlaceCard } from './NewPlaceCard';
import { PlaceCard } from './PlaceCard';
import { formatDistance } from './places-format';
import {
  findSaved,
  fromApple,
  fromSaved,
  fromVisit,
  matchesQuery,
  metersBetween,
  type MapPlace,
} from './places-model';
import { PlacesBrowse } from './PlacesBrowse';
import { PlacesSheet, useSheetInset, type SheetStop } from './PlacesSheet';
import { promptForListName } from './prompts';
import { VisitsCard } from './VisitsCard';

const WORLD: MapRegion = { latitude: 20, longitude: 0, latitudeDelta: 120, longitudeDelta: 120 };

const DRAFT_PIN_ID = 'draft';

const hasCoordinate = (place: MapPlace): place is MapPlace & { coordinate: MapCoordinate } =>
  place.coordinate !== null;

function focusOn(key: string, places: readonly MapPlace[]): MapFocus | null {
  const coordinates = places.filter(hasCoordinate).map((place) => place.coordinate);
  return coordinates.length > 0 ? { key, coordinates } : null;
}

function MapButton({
  icon,
  label,
  onPress,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const styles = useStyles(() => ({
    button: { alignItems: 'center', height: 48, justifyContent: 'center', width: 48 },
  }));
  return (
    <PressableScale accessibilityLabel={label} onPress={onPress} testID={testID}>
      <Surface radius="pill" style={styles.button}>
        <AppIcon name={icon} size={20} />
      </Surface>
    </PressableScale>
  );
}

/** The saved places as a map with a sheet over it. `initialPlaceId` opens on that place's card. */
export function PlacesScreen({
  initialPlaceId,
  inviteToken,
}: {
  initialPlaceId?: string;
  inviteToken?: string;
}) {
  const router = useRouter();
  const isFocused = useIsFocused();
  const drawerOpen = useSideDrawerOpen();
  const { top } = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const { currentUser } = useAuth();
  const styles = useStyles((theme) => ({
    screen: { backgroundColor: theme.colors.background, flex: 1 },
    controls: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      left: 16,
      position: 'absolute',
      right: 16,
    },
    status: { alignItems: 'center', gap: 12, padding: 24 },
  }));

  const map = useRef<PlacesMapRef>(null);
  const region = useRef(WORLD);
  const readRegion = useCallback(() => region.current, []);
  const [stop, setStop] = useState<SheetStop>('half');
  const [query, setQuery] = useState('');
  const [listId, setListId] = useState<string | null>(null);
  // What the sheet shows when no place is open. A place opened from it comes back to it.
  const [panel, setPanel] = useState<'browse' | 'list' | 'new' | 'visits'>('browse');
  const [visitQuery, setVisitQuery] = useState('');
  const [draftPin, setDraftPin] = useState<MapCoordinate | null>(null);
  const [here, setHere] = useState<MapCoordinate | null>(null);
  const [movedFocus, setMovedFocus] = useState<MapFocus | null>(null);
  const [selection, setSelection] = useState<{ id: string; found: MapPlace | null } | null>(
    initialPlaceId ? { id: initialPlaceId, found: null } : null,
  );

  const places = usePlaces();
  const listsQuery = usePlaceLists();
  const createList = useCreatePlaceList();
  const history = useVisitHistory({ enabled: panel === 'visits' });
  const detail = usePlace(selection && !selection.found ? selection.id : undefined);
  const search = usePlaceSearch(query, readRegion);

  const lists = useMemo(() => listsQuery.data ?? [], [listsQuery.data]);
  const mine = useMemo(() => (places.data ?? []).map(fromSaved), [places.data]);
  // Shared lists hold places other people saved, so they are known but not in `mine`.
  const known = useMemo(() => {
    const byId = new Map(
      lists.flatMap((list) => list.places).map((place) => [place.placeId, fromSaved(place)]),
    );
    for (const place of mine) {
      byId.set(place.id, place);
    }
    return [...byId.values()];
  }, [lists, mine]);
  const list = lists.find((candidate) => candidate.id === listId);
  const searching = query.trim().length > 0;
  // Apple knows more about a place than the saved text does, so its match for a saved place shows
  // that saved record, whether or not the words typed appear in it.
  const { found, shown } = useMemo(() => {
    if (!searching) {
      return { found: [], shown: list ? list.places.map(fromSaved) : mine };
    }
    const saved = new Set(known.filter((place) => matchesQuery(place, query)));
    const unsaved: MapPlace[] = [];
    for (const result of search.results.map(fromApple)) {
      const match = findSaved(result, known);
      if (match) {
        saved.add(match);
      } else {
        unsaved.push(result);
      }
    }
    return { found: unsaved, shown: [...saved] };
  }, [known, list, mine, query, search.results, searching]);

  const visited = useMemo(
    () => [
      ...new Map(
        (history.data ?? []).flatMap(({ place }) => (place ? [[place.id, fromVisit(place)]] : [])),
      ).values(),
    ],
    [history.data],
  );
  const onMap = panel === 'visits' ? visited : [...shown, ...found];
  const selected = selection
    ? (known.find((place) => place.id === selection.id) ??
      selection.found ??
      (detail.data ? fromSaved(detail.data) : null))
    : null;
  const pins = useMemo(() => {
    const all = panel === 'visits' ? [...visited] : [...shown, ...found];
    if (selected && !all.some((place) => place.id === selected.id)) {
      all.push(selected);
    }
    const placed = all.filter(hasCoordinate).map((place) => ({
      ...place.coordinate,
      id: place.id,
      saved: place.savedId !== null,
      title: place.name,
    }));
    return draftPin
      ? [...placed, { ...draftPin, id: DRAFT_PIN_ID, saved: false, title: 'New place' }]
      : placed;
  }, [draftPin, found, panel, selected, shown, visited]);
  // Until something is opened or searched, the map frames the linked place or everything saved.
  const openingFocus = initialPlaceId
    ? selected && focusOn(`place:${selected.id}`, [selected])
    : focusOn('saved', mine);
  const focus = movedFocus ?? openingFocus;
  const bottomInset = useSheetInset(stop);

  const metric = getLocales()[0]?.measurementSystem === 'metric';
  const distanceTo = (place: MapPlace) =>
    here && place.coordinate ? formatDistance(metersBetween(here, place.coordinate), metric) : null;

  function open(place: MapPlace) {
    setPanel((current) => (current === 'visits' ? current : 'browse'));
    setDraftPin(null);
    setSelection({ id: place.id, found: place.savedId ? null : place });
    setMovedFocus((current) => focusOn(`place:${place.id}`, [place]) ?? current);
    setStop('half');
  }

  function close() {
    setMovedFocus(focus);
    setSelection(null);
    setStop('half');
  }

  function selectList(id: string | null) {
    setListId(id);
    const next = lists.find((candidate) => candidate.id === id);
    const shownPlaces = next ? next.places.map(fromSaved) : mine;
    setMovedFocus((current) => focusOn(`list:${id ?? 'all'}`, shownPlaces) ?? current);
  }

  function showPanel(next: typeof panel) {
    setPanel(next);
    setDraftPin(null);
    setStop('half');
  }

  function pinDraft(coordinate: MapCoordinate | null) {
    setDraftPin(coordinate);
    if (coordinate) {
      setStop('half');
      setMovedFocus({
        coordinates: [coordinate],
        key: `draft:${coordinate.latitude},${coordinate.longitude}`,
      });
    }
  }

  function addList() {
    promptForListName((name) =>
      createList.mutate(name, { onError: () => Alert.alert('Could not create this list') }),
    );
  }

  function ask(place: MapPlace) {
    const where = place.address ? `${place.name} (${place.address})` : place.name;
    router.push({ pathname: NEW_CHAT_ROUTE, params: { seed: `Tell me about ${where}. ` } });
  }

  return (
    <View style={styles.screen} testID="places-screen">
      <PlacesMap
        bottomInset={bottomInset}
        focus={focus}
        onRegionChange={({
          nativeEvent: { latitude, longitude, latitudeDelta, longitudeDelta },
        }) => {
          region.current = { latitude, longitude, latitudeDelta, longitudeDelta };
        }}
        onSelectPin={({ nativeEvent: { id } }) => {
          const place = onMap.find((candidate) => candidate.id === id);
          if (place) {
            open(place);
          }
        }}
        onSelectPlace={({ nativeEvent: { place } }) => {
          const tapped = fromApple(place);
          open(findSaved(tapped, known) ?? tapped);
        }}
        onUserLocation={({ nativeEvent: { denied, latitude, longitude } }) => {
          if (denied) {
            Alert.alert('Location is off', undefined, [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Settings',
                onPress: () => {
                  void Linking.openSettings();
                },
              },
            ]);
          } else if (latitude !== undefined && longitude !== undefined) {
            setHere({ latitude, longitude });
          }
        }}
        pinColor={colors.primary}
        pins={pins}
        ref={map}
        selectedId={selection?.id ?? null}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="box-none" style={[styles.controls, { top: top + 4 }]}>
        <MapButton
          icon={initialPlaceId ? 'chevron.left' : 'line.3.horizontal'}
          label={initialPlaceId ? 'Back' : 'Open menu'}
          onPress={() => (initialPlaceId ? router.back() : setSideDrawerOpen(true))}
          testID={initialPlaceId ? 'places-back' : 'places-menu-button'}
        />
        <MapButton
          icon="location"
          label="My location"
          onPress={() => {
            void map.current?.showUserLocation();
          }}
          testID="places-locate"
        />
      </View>
      <PlacesSheet onStopChange={setStop} stop={stop} visible={isFocused && !drawerOpen}>
        {selection && selected ? (
          <PlaceCard
            // The list stops at 200 places, so an older one of yours is recognised by its owner.
            canEdit={
              mine.some((place) => place.id === selected.id) ||
              (detail.data !== undefined && detail.data.userId === currentUser?.id)
            }
            detail={detail.data}
            distance={distanceTo(selected)}
            key={selected.id}
            lists={lists}
            onAsk={() => ask(selected)}
            onClose={close}
            onCreateList={addList}
            onExpand={() => setStop('full')}
            onRemoved={close}
            onSaved={(id) => setSelection({ id, found: null })}
            place={selected}
          />
        ) : selection ? (
          <View style={styles.status}>
            {detail.isError ? (
              <>
                <AppText variant="headline">Place unavailable</AppText>
                <Button
                  label="Try again"
                  onPress={() => {
                    void detail.refetch();
                  }}
                  size="sm"
                  variant="secondary"
                />
                <Button label="All places" onPress={close} size="sm" variant="ghost" />
              </>
            ) : (
              <ActivityIndicator color={colors.mutedForeground} />
            )}
          </View>
        ) : panel === 'visits' ? (
          <VisitsCard
            isError={history.isError}
            isPending={history.isPending}
            onClose={() => showPanel('browse')}
            onExpand={() => setStop('full')}
            onOpen={(place) => open(known.find(({ id }) => id === place.id) ?? fromVisit(place))}
            onQueryChange={setVisitQuery}
            onRetry={() => {
              void history.refetch();
            }}
            query={visitQuery}
            visits={history.data ?? []}
          />
        ) : panel === 'new' ? (
          <NewPlaceCard
            here={here}
            initialName={query.trim()}
            onClose={() => showPanel('browse')}
            onLocate={() => {
              void map.current?.showUserLocation();
            }}
            onPin={pinDraft}
            onSaved={(id, coordinate) => {
              setQuery('');
              showPanel('browse');
              setSelection({ id, found: null });
              if (coordinate) {
                setMovedFocus({ coordinates: [coordinate], key: `place:${id}` });
              }
            }}
            readRegion={readRegion}
          />
        ) : panel === 'list' && list ? (
          <ListCard
            key={list.id}
            list={list}
            onClose={() => setPanel('browse')}
            onDeleted={() => {
              setPanel('browse');
              selectList(null);
            }}
          />
        ) : (
          <PlacesBrowse
            distanceTo={distanceTo}
            found={found}
            inviteToken={inviteToken}
            isError={places.isError}
            isPending={places.isPending}
            isSearchError={search.isError}
            isSearching={search.isSearching}
            listId={list?.id ?? null}
            lists={lists}
            onAdd={() => {
              setPanel('new');
              setStop('full');
            }}
            onCreateList={addList}
            onManageList={() => setPanel('list')}
            onOpen={open}
            onQueryChange={setQuery}
            onRetry={() => {
              void places.refetch();
            }}
            onRetrySearch={() => {
              void search.retry();
            }}
            onSearchFocus={() => setStop('full')}
            onSearchSubmit={() => {
              Keyboard.dismiss();
              setStop('half');
              setMovedFocus(
                (current) => focusOn(`search:${query.trim()}`, [...shown, ...found]) ?? current,
              );
            }}
            onSelectList={selectList}
            onShowVisits={() => {
              setVisitQuery('');
              showPanel('visits');
            }}
            places={shown}
            query={query}
          />
        )}
      </PlacesSheet>
    </View>
  );
}
