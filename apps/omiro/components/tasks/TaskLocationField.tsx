import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View, type TextInputInstance } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { TextField } from '~/components/ui';
import AppIcon from '~/components/ui/icon';
import {
  appleMapsSearchUrl,
  lookupAppleMapPlace,
  renderAppleMapSnapshot,
  searchAppleMapPlaces,
  type AppleMapPlace,
} from '~/services/location/apple-maps';

type MapSnapshot = {
  uri: string;
  location: string;
  latitude: number;
  longitude: number;
};

export function TaskLocationField({
  value,
  onSave,
  onError,
}: {
  value: string;
  onSave: (value: string) => Promise<boolean>;
  onError?: (message: string) => void;
}) {
  const { foreground, mutedForeground } = useAppTheme().colors;
  const savedLocation = value.trim();
  const [syncedLocation, setSyncedLocation] = useState(savedLocation);
  const [draft, setDraft] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<AppleMapPlace[]>([]);
  const [previewOverride, setPreviewOverride] = useState<string | null>(null);
  const [previewCoords, setPreviewCoords] = useState<{
    location: string;
    latitude: number;
    longitude: number;
  } | null>(null);
  const [mapSnapshot, setMapSnapshot] = useState<MapSnapshot | null>(null);
  const input = useRef<TextInputInstance>(null);
  const selecting = useRef(false);
  const saving = useRef(false);
  if (savedLocation !== syncedLocation) {
    setSyncedLocation(savedLocation);
    setPreviewOverride(null);
  }
  const previewLocation = previewOverride ?? savedLocation;
  const currentCoords = previewCoords?.location === previewLocation ? previewCoords : null;
  const shown = draft ?? value;
  const query = shown.trim();
  const visibleSuggestions = focused && query.length >= 3 ? suggestions : [];
  const styles = useStyles((theme) => ({
    stack: { gap: 8 },
    label: {
      ...theme.textVariants.overline,
      color: theme.colors.mutedForeground,
    },
    input: { minHeight: 44, fontSize: 16 },
    suggestions: {
      borderColor: theme.colors.border,
      borderRadius: theme.borderRadii.lg,
      borderWidth: 1,
      overflow: 'hidden',
      backgroundColor: theme.colors.card,
    },
    suggestion: {
      alignItems: 'flex-start',
      borderBottomColor: theme.colors.border,
      borderBottomWidth: 1,
      flexDirection: 'row',
      gap: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    suggestionLast: { borderBottomWidth: 0 },
    suggestionText: { flex: 1, gap: 2, minWidth: 0 },
    suggestionMain: { ...theme.textVariants.footnote, color: theme.colors.foreground },
    suggestionSecondary: {
      ...theme.textVariants.caption1,
      color: theme.colors.mutedForeground,
    },
    mapButton: {
      borderColor: theme.colors.border,
      borderRadius: theme.borderRadii.xl,
      borderWidth: 1,
      overflow: 'hidden',
      backgroundColor: theme.colors.secondary,
    },
    mapImage: { height: 140, width: '100%' },
    mapFallback: {
      alignItems: 'center',
      gap: 8,
      height: 100,
      justifyContent: 'center',
      paddingHorizontal: 16,
    },
    mapFallbackText: {
      ...theme.textVariants.footnote,
      color: theme.colors.mutedForeground,
      fontWeight: '600',
    },
  }));

  useEffect(() => {
    if (!focused || query.length < 3) {
      return;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      void searchAppleMapPlaces(query).then((next) => {
        if (!cancelled) {
          setSuggestions(next.slice(0, 5));
        }
      });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [focused, query]);

  useEffect(() => {
    if (!previewLocation || currentCoords) {
      return;
    }
    let cancelled = false;
    const location = previewLocation;
    const timer = setTimeout(() => {
      void lookupAppleMapPlace(location).then((place) => {
        if (!cancelled && place) {
          setPreviewCoords({
            location,
            latitude: place.latitude,
            longitude: place.longitude,
          });
        }
      });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [currentCoords, previewLocation]);

  useEffect(() => {
    if (!previewLocation || !currentCoords) {
      return;
    }
    let cancelled = false;
    const { latitude, longitude, location } = currentCoords;
    void renderAppleMapSnapshot(latitude, longitude).then((uri) => {
      if (!cancelled && uri) {
        setMapSnapshot({ uri, location, latitude, longitude });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentCoords, previewLocation]);

  const mapUri =
    mapSnapshot &&
    currentCoords &&
    mapSnapshot.location === previewLocation &&
    mapSnapshot.latitude === currentCoords.latitude &&
    mapSnapshot.longitude === currentCoords.longitude
      ? mapSnapshot.uri
      : null;

  async function commit() {
    if (saving.current) {
      return;
    }
    const next = (draft ?? value).trim();
    if (next === savedLocation) {
      setPreviewOverride(null);
      setDraft(null);
      return;
    }
    saving.current = true;
    try {
      const saved = await onSave(next);
      if (saved) {
        setPreviewOverride(next);
        setDraft(null);
      } else {
        onError?.('Unable to save location.');
      }
    } finally {
      saving.current = false;
    }
  }

  async function chooseSuggestion(place: AppleMapPlace) {
    selecting.current = true;
    input.current?.blur();
    setSuggestions([]);
    setFocused(false);
    const label = place.address || place.title;
    setDraft(label);
    setPreviewOverride(label);
    setPreviewCoords({ location: label, latitude: place.latitude, longitude: place.longitude });
    const saved = await onSave(label);
    if (saved) {
      setDraft(null);
    } else {
      setPreviewOverride(null);
      onError?.('Unable to save location.');
    }
  }

  return (
    <View style={styles.stack}>
      <Text style={styles.label}>Location</Text>
      <TextField
        accessibilityLabel="Location"
        blurOnSubmit
        onChangeText={(next) => {
          setDraft(next);
          setSuggestions([]);
        }}
        onBlur={() => {
          setFocused(false);
          setSuggestions([]);
          if (selecting.current) {
            selecting.current = false;
            return;
          }
          void commit();
        }}
        onFocus={() => {
          setFocused(true);
          setSuggestions([]);
        }}
        onSubmitEditing={() => {
          void commit();
        }}
        placeholder="Add a location"
        ref={input}
        returnKeyType="done"
        style={styles.input}
        testID="task-location-input"
        value={shown}
      />
      {visibleSuggestions.length > 0 ? (
        <View style={styles.suggestions} testID="task-location-suggestions">
          {visibleSuggestions.map((place, index) => (
            <Pressable
              accessibilityLabel={`${place.title}${place.subtitle ? `, ${place.subtitle}` : ''}`}
              accessibilityRole="button"
              key={place.id}
              onPress={() => {
                void chooseSuggestion(place);
              }}
              style={[
                styles.suggestion,
                index === visibleSuggestions.length - 1 && styles.suggestionLast,
              ]}
              testID={`task-location-suggestion-${index}`}
            >
              <AppIcon name="mappin.and.ellipse" size={16} tintColor={mutedForeground} />
              <View style={styles.suggestionText}>
                <Text numberOfLines={1} style={styles.suggestionMain}>
                  {place.title}
                </Text>
                {place.subtitle ? (
                  <Text numberOfLines={1} style={styles.suggestionSecondary}>
                    {place.subtitle}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
      {previewLocation ? (
        <Pressable
          accessibilityLabel={`Open map for ${previewLocation}`}
          accessibilityRole="button"
          onPress={() => {
            void Linking.openURL(appleMapsSearchUrl(previewLocation));
          }}
          style={styles.mapButton}
          testID="task-location-map"
        >
          {mapUri ? (
            <Image
              accessibilityLabel={`Map preview for ${previewLocation}`}
              contentFit="cover"
              source={{ uri: mapUri }}
              style={styles.mapImage}
            />
          ) : (
            <View style={styles.mapFallback}>
              <AppIcon name="mappin.and.ellipse" size={20} tintColor={foreground} />
              <Text style={styles.mapFallbackText}>Open in Apple Maps</Text>
            </View>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}
