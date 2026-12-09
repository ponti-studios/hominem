import type { RefObject } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  type TextInputInstance,
} from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { useAppTheme, useStyles } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';
import AppIcon from '~/components/ui/icon';
import { Surface } from '~/components/ui/surface';
import t from '~/translations';

interface ChatSearchBarProps {
  inputRef: RefObject<TextInputInstance | null>;
  onChangeQuery: (value: string) => void;
  onClose: () => void;
  query: string;
  resultCount: number;
  isSearching: boolean;
}

// Search, as the composer flattened into one line. It takes the composer's
// place in the dock, so it floats above the keyboard and the header stays as
// small as it is: no card dropping in from the top, no field under the header.
export function ChatSearchBar({
  inputRef,
  onChangeQuery,
  onClose,
  query,
  resultCount,
  isSearching,
}: ChatSearchBarProps) {
  const { foreground, mutedForeground } = useAppTheme().colors;
  const hasQuery = query.trim().length > 0;
  const styles = useStyles((theme) => ({
    bar: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 10,
      height: 56,
      paddingLeft: 18,
      paddingRight: 6,
    },
    input: {
      color: theme.colors.foreground,
      flex: 1,
      fontSize: 17,
      fontWeight: '600',
      paddingVertical: 0,
    },
    count: {
      color: theme.colors.foreground,
      fontSize: 13,
      fontWeight: '600',
      opacity: 0.6,
    },
    close: {
      alignItems: 'center',
      backgroundColor: theme.colors.secondary,
      borderRadius: borderRadii.md,
      height: 44,
      justifyContent: 'center',
      width: 44,
    },
  }));

  return (
    <Animated.View entering={FadeIn.duration(160)} testID="chat-search-bar">
      <Surface shadow={false} style={styles.bar}>
        <AppIcon name="magnifyingglass" size={18} tintColor={foreground} />
        <TextInput
          ref={inputRef}
          autoFocus
          accessibilityLabel={t.chat.search.title}
          cursorColor={foreground}
          onChangeText={onChangeQuery}
          placeholder={t.chat.search.placeholder}
          placeholderTextColor={mutedForeground}
          returnKeyType="search"
          selectionColor={foreground}
          style={styles.input}
          testID="chat-search-input"
          value={query}
        />
        {isSearching ? (
          <ActivityIndicator color={foreground} size="small" />
        ) : hasQuery ? (
          <Text style={styles.count}>{t.chat.search.results(resultCount)}</Text>
        ) : null}
        <Pressable
          accessibilityLabel={t.chat.search.close}
          accessibilityRole="button"
          onPress={onClose}
          style={styles.close}
          testID="chat-search-close"
        >
          <AppIcon name="xmark" size={18} tintColor={foreground} />
        </Pressable>
      </Surface>
    </Animated.View>
  );
}
