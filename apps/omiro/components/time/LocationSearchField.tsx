import * as Location from 'expo-location';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import { PressableRow } from '~/components/ui/pressable-row';
import { TextField } from '~/components/ui/text-field';

const MIN_QUERY_LENGTH = 3;
const SEARCH_DEBOUNCE_MS = 350;
const MAX_SUGGESTIONS = 5;

function formatAddress(address: Location.LocationGeocodedAddress) {
  const streetLine = [address.streetNumber, address.street].filter(Boolean).join(' ');
  const parts = [streetLine || address.name, address.city, address.region].filter(
    (part, index, arr): part is string => Boolean(part) && arr.indexOf(part) === index,
  );
  return parts.join(', ');
}

export function LocationSearchField({
  onChange,
  testID,
  value,
}: {
  onChange: (value: string) => void;
  testID?: string;
  value: string;
}) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [settledQuery, setSettledQuery] = useState<string | null>(null);
  const requestId = useRef(0);
  const styles = useStyles((theme) => ({
    field: { gap: 8 },
    searchingState: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
    suggestions: { gap: 4 },
    suggestion: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      borderRadius: borderRadii.md,
      backgroundColor: theme.colors.card,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    suggestionText: { ...theme.textVariants.body, flex: 1 },
  }));

  const isQueryLongEnough = value.trim().length >= MIN_QUERY_LENGTH;
  const isSearching = isQueryLongEnough && settledQuery !== value.trim();
  useEffect(() => {
    const trimmed = value.trim();
    const thisRequest = ++requestId.current;
    if (trimmed.length < MIN_QUERY_LENGTH) {
      return;
    }
    const timeout = setTimeout(() => {
      void (async () => {
        try {
          const matches = await Location.geocodeAsync(trimmed);
          const addresses = await Promise.all(
            matches.slice(0, MAX_SUGGESTIONS).map((match) => Location.reverseGeocodeAsync(match)),
          );
          if (requestId.current !== thisRequest) {
            return;
          }
          const labels = addresses.reduce<string[]>((uniqueLabels, results) => {
            const address = results[0];
            if (!address) {
              return uniqueLabels;
            }
            const label = formatAddress(address);
            if (label && !uniqueLabels.includes(label)) {
              uniqueLabels.push(label);
            }
            return uniqueLabels;
          }, []);
          setSuggestions(labels);
        } catch {
          if (requestId.current === thisRequest) {
            setSuggestions([]);
          }
        } finally {
          if (requestId.current === thisRequest) {
            setSettledQuery(trimmed);
          }
        }
      })();
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [value]);

  return (
    <View style={styles.field}>
      <TextField
        autoFocus
        onChangeText={(next) => {
          onChange(next);
        }}
        placeholder="Add location"
        testID={testID}
        value={value}
      />
      {isSearching ? (
        <View style={styles.searchingState}>
          <ActivityIndicator size="small" />
          <AppText variant="footnote" tone="mutedForeground">
            Searching…
          </AppText>
        </View>
      ) : null}
      {isQueryLongEnough && suggestions.length > 0 ? (
        <View style={styles.suggestions}>
          {suggestions.map((suggestion) => (
            <PressableRow
              key={suggestion}
              accessibilityLabel={`Use location ${suggestion}`}
              onPress={() => onChange(suggestion)}
              style={styles.suggestion}
              testID="time-block-location-suggestion"
            >
              <AppIcon name="mappin.and.ellipse" size={16} />
              <Text style={styles.suggestionText}>{suggestion}</Text>
            </PressableRow>
          ))}
        </View>
      ) : null}
    </View>
  );
}
