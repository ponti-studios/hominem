import {
  fetchGooglePlaceDetails,
  fetchGooglePlaceSuggestions,
  googleMapsSearchUrl,
  googleMapsStaticMapUrl,
  type GooglePlaceSuggestion,
} from '@hominem/utils/google-maps';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View, type TextInputInstance } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { TextField } from '~/components/ui';
import AppIcon from '~/components/ui/icon';
import { env } from '~/env';

function newSessionToken() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function TaskLocationField({
  value,
  onSave,
  onError,
  apiKey = env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY,
}: {
  value: string;
  onSave: (value: string) => Promise<boolean>;
  onError?: (message: string) => void;
  apiKey?: string;
}) {
  const { foreground, mutedForeground } = useAppTheme().colors;
  const [draft, setDraft] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<GooglePlaceSuggestion[]>([]);
  const [previewLocation, setPreviewLocation] = useState(value.trim());
  const [previewCoords, setPreviewCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [lookupPending, setLookupPending] = useState(false);
  const input = useRef<TextInputInstance>(null);
  const selecting = useRef(false);
  const [sessionToken] = useState(newSessionToken);
  const shown = draft ?? value;
  const query = shown.trim();
  const visibleSuggestions = apiKey && focused && query.length >= 3 ? suggestions : [];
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
    if (!apiKey || !focused || query.length < 3) {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetchGooglePlaceSuggestions({
        apiKey,
        query,
        sessionToken,
        signal: controller.signal,
      })
        .then((next) => {
          if (!controller.signal.aborted) {
            setSuggestions(next.slice(0, 5));
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setSuggestions([]);
          }
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [apiKey, focused, query, sessionToken]);

  async function commit() {
    const next = (draft ?? value).trim();
    if (next === value) {
      setDraft(null);
      return;
    }
    const saved = await onSave(next);
    if (saved) {
      setPreviewLocation(next);
      setPreviewCoords(null);
      setDraft(null);
    } else {
      onError?.('Unable to save location.');
    }
  }

  async function chooseSuggestion(suggestion: GooglePlaceSuggestion) {
    selecting.current = true;
    input.current?.blur();
    setSuggestions([]);
    setFocused(false);
    setDraft(suggestion.label);
    setPreviewLocation(suggestion.label);
    setLookupPending(true);
    let label = suggestion.label;
    try {
      const details = await fetchGooglePlaceDetails({
        apiKey,
        placeId: suggestion.placeId,
        sessionToken,
      });
      if (details.label) {
        label = details.label;
      }
      setPreviewCoords({ latitude: details.latitude, longitude: details.longitude });
    } catch {
      // Keep the prediction text if place details are unavailable.
      setPreviewCoords(null);
    } finally {
      setLookupPending(false);
    }
    setDraft(label);
    setPreviewLocation(label);
    const saved = await onSave(label);
    if (saved) {
      setDraft(null);
    } else {
      onError?.('Unable to save location.');
    }
  }

  const mapUrl = googleMapsStaticMapUrl({
    apiKey,
    location: previewLocation,
    latitude: previewCoords?.latitude,
    longitude: previewCoords?.longitude,
    width: 600,
    height: 240,
  });

  return (
    <View style={styles.stack}>
      <Text style={styles.label}>Location</Text>
      <TextField
        accessibilityLabel="Location"
        blurOnSubmit
        onChangeText={(next) => {
          setDraft(next);
          setPreviewCoords(null);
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
        onFocus={() => setFocused(true)}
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
          {visibleSuggestions.map((suggestion, index) => (
            <Pressable
              accessibilityLabel={`${suggestion.mainText}${suggestion.secondaryText ? `, ${suggestion.secondaryText}` : ''}`}
              accessibilityRole="button"
              key={suggestion.placeId}
              onPress={() => {
                void chooseSuggestion(suggestion);
              }}
              style={[styles.suggestion, index === suggestions.length - 1 && styles.suggestionLast]}
              testID={`task-location-suggestion-${index}`}
            >
              <AppIcon name="mappin.and.ellipse" size={16} tintColor={mutedForeground} />
              <View style={styles.suggestionText}>
                <Text numberOfLines={1} style={styles.suggestionMain}>
                  {suggestion.mainText}
                </Text>
                {suggestion.secondaryText ? (
                  <Text numberOfLines={1} style={styles.suggestionSecondary}>
                    {suggestion.secondaryText}
                  </Text>
                ) : null}
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}
      {lookupPending ? <Text style={styles.suggestionSecondary}>Looking up address…</Text> : null}
      {previewLocation ? (
        <Pressable
          accessibilityLabel={`Open map for ${previewLocation}`}
          accessibilityRole="button"
          onPress={() => {
            void Linking.openURL(googleMapsSearchUrl(previewLocation));
          }}
          style={styles.mapButton}
          testID="task-location-map"
        >
          {mapUrl ? (
            <Image
              accessibilityLabel={`Map preview for ${previewLocation}`}
              contentFit="cover"
              source={{ uri: mapUrl }}
              style={styles.mapImage}
            />
          ) : (
            <View style={styles.mapFallback}>
              <AppIcon name="mappin.and.ellipse" size={20} tintColor={foreground} />
              <Text style={styles.mapFallbackText}>View on Google Maps</Text>
            </View>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}
