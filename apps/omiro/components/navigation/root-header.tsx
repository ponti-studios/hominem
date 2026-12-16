import { Text, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';

import { setSideDrawerOpen } from './side-drawer-store';

interface RootHeaderSearch {
  // What VoiceOver calls the button when search is closed, e.g. "Search chats".
  label: string;
  open: boolean;
  onPress: () => void;
  testID: string;
}

interface RootHeaderProps {
  // The screen's name, shown centered ("Chat", "Notes", "Tasks").
  label: string;
  search?: RootHeaderSearch;
  // A pushed screen shows a back button where the root screens show the menu.
  onBack?: () => void;
  testID?: string;
}

// Claude's header: the menu on the left, the screen name in the middle, and
// search on the right where a screen has it.
export function RootHeader({ label, search, onBack, testID }: RootHeaderProps) {
  const { foreground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    row: { alignItems: 'center', flexDirection: 'row', minHeight: 44 },
    title: {
      ...theme.textVariants.headline,
      color: theme.colors.foreground,
      flex: 1,
      textAlign: 'center',
    },
    side: { height: 44, width: 44 },
  }));
  return (
    <View style={styles.row} testID={testID}>
      <IconButton
        accessibilityLabel={onBack ? 'Back' : 'Menu'}
        onPress={onBack ?? (() => setSideDrawerOpen(true))}
        style={styles.side}
        testID={onBack ? 'back-button' : 'menu-button'}
        variant="plain"
      >
        <AppIcon
          name={onBack ? 'chevron.left' : 'line.3.horizontal'}
          size={20}
          tintColor={foreground}
        />
      </IconButton>
      <Text accessibilityRole="header" style={styles.title}>
        {label}
      </Text>
      {search ? (
        <IconButton
          accessibilityLabel={search.open ? 'Close search' : search.label}
          onPress={search.onPress}
          style={styles.side}
          testID={search.testID}
          variant="plain"
        >
          <AppIcon
            name={search.open ? 'xmark' : 'magnifyingglass'}
            size={18}
            tintColor={foreground}
          />
        </IconButton>
      ) : (
        <View style={styles.side} />
      )}
    </View>
  );
}
