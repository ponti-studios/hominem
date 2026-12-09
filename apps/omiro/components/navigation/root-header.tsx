import { router } from 'expo-router';
import { Text, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { SETTINGS_ROUTE } from '~/services/navigation/routes';

interface RootHeaderSearch {
  // What VoiceOver calls the button when search is closed, e.g. "Search chats".
  label: string;
  open: boolean;
  onPress: () => void;
  testID: string;
}

interface RootHeaderProps {
  // The screen's name, shown as the mono eyebrow ("Chat", "Notes", "Tasks").
  label: string;
  search?: RootHeaderSearch;
  testID?: string;
}

// One Thing header: the screen name as a small mono label, search and account
// as quiet round buttons. No big title and no drawer button — the side drawer
// has no entry point from the root screens any more (chosen 2026-12-09), and
// Settings also lives in the dock's account slot.
export function RootHeader({ label, search, testID }: RootHeaderProps) {
  const { accent, card, foreground, primary } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    row: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 44 },
    name: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8 },
    dot: {
      backgroundColor: theme.colors.primary,
      borderRadius: theme.borderRadii.pill,
      height: 6,
      width: 6,
    },
    label: { ...theme.textVariants.overline, color: theme.colors.mutedForeground },
    round: { borderRadius: theme.borderRadii.pill },
  }));
  return (
    <View style={styles.row} testID={testID}>
      <View style={styles.name}>
        <View style={styles.dot} />
        <Text accessibilityRole="header" style={styles.label}>
          {label}
        </Text>
      </View>
      {search ? (
        <IconButton
          accessibilityLabel={search.open ? 'Close search' : search.label}
          onPress={search.onPress}
          size="md"
          style={[styles.round, { backgroundColor: search.open ? accent : card }]}
          testID={search.testID}
        >
          <AppIcon
            name={search.open ? 'xmark' : 'magnifyingglass'}
            size={18}
            tintColor={foreground}
          />
        </IconButton>
      ) : null}
      <IconButton
        accessibilityLabel="Settings"
        onPress={() => router.push(SETTINGS_ROUTE)}
        size="md"
        style={[styles.round, { backgroundColor: accent }]}
        testID="account-button"
      >
        <AppIcon name="person.crop.circle" size={20} tintColor={primary} />
      </IconButton>
    </View>
  );
}
