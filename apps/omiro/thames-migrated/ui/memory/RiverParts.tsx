import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, Text, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { factsLabel } from '../../domain/memory';
import { SearchIcon } from '../primitives/icons';
import { useThamesTheme } from '../primitives/theme';
import { useStyles } from '../primitives/useStyles';
import { TrashIcon } from './RiverRows';
import { makeStyles } from './riverStyles';

/** The first sync is running and no fact has arrived: a spinner, a line, and rows on their way. */
export function LoadingFirst() {
  const styles = useStyles(makeStyles);
  const { colors } = useThamesTheme();
  return (
    <View style={styles.center} accessibilityLiveRegion="polite">
      <View style={styles.centerLoading}>
        <ActivityIndicator color={colors['text-accent']} />
        <Text style={styles.centerLoadingTitle}>Getting your facts</Text>
        <Text style={styles.centerSub}>Newest first · the rest follows</Text>
      </View>
      <View style={styles.skeletonCard}>
        {[82, 58, 70, 64, 76, 52].map((width) => {
          const bar = { width: `${width}%` } as const;
          return (
            <View key={width} style={styles.skeletonLine}>
              <View style={[styles.skeleton, bar]} />
              <View style={styles.skeletonSaved} />
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Nothing is kept, and the sync is done. */
export function NothingKept({ note }: { note: string | null }) {
  const styles = useStyles(makeStyles);
  const { colors } = useThamesTheme();
  return (
    <View style={styles.center}>
      <View style={styles.centerBlock}>
        <View style={styles.emptyMark}>
          <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
            <Path
              d="M5 12.5l4.5 4.5L19 7.5"
              stroke={colors['text-accent']}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </View>
        <Text style={styles.centerTitle}>Nothing kept yet</Text>
        <Text style={styles.centerSub}>Facts kept on your Hominem account show up here.</Text>
        {note ? <Text style={styles.centerNote}>{note}</Text> : null}
      </View>
    </View>
  );
}

export function SearchField({
  count,
  query,
  onChange,
}: {
  count: number;
  query: string;
  onChange: (text: string) => void;
}) {
  const styles = useStyles(makeStyles);
  const { colors } = useThamesTheme();
  const [focused, setFocused] = useState(false);
  const input = useRef<React.ElementRef<typeof TextInput>>(null);
  return (
    // The whole pill focuses the field, not just the text area.
    <Pressable
      accessible={false}
      onPress={() => input.current?.focus()}
      style={[styles.search, focused && styles.searchFocused]}
    >
      <SearchIcon size={18} color={colors.tertiary} />
      <TextInput
        ref={input}
        accessibilityLabel="Search facts"
        autoCapitalize="none"
        autoCorrect={false}
        onBlur={() => setFocused(false)}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        placeholder={`Search ${factsLabel(count)}`}
        placeholderTextColor={colors.tertiary}
        returnKeyType="search"
        selectionColor={colors['text-accent']}
        style={styles.searchInput}
        value={query}
      />
    </Pressable>
  );
}

/** "Removed · Undo": five seconds to change your mind, before the server delete is sent. */
export function UndoToast({ count, onUndo }: { count: number; onUndo: () => void }) {
  const styles = useStyles(makeStyles);
  const { colors } = useThamesTheme();
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(shown, { toValue: 1, duration: 200, useNativeDriver: true }).start();
  }, [shown]);
  const rise = {
    opacity: shown,
    transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
  };
  return (
    <Animated.View style={[styles.toast, rise]}>
      <TrashIcon color={colors['text-secondary']} />
      <Text style={styles.toastText}>{count > 1 ? `Removed ${count}` : 'Removed'}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Undo remove"
        hitSlop={10}
        onPress={onUndo}
      >
        <Text style={styles.toastUndo}>Undo</Text>
      </Pressable>
    </Animated.View>
  );
}
