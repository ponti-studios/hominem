import { Text, View } from 'react-native';

import { fontFamilies, useAppTheme, useStyles } from '~/components/theme';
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
  // Sets the name large and left-aligned under the buttons, in the studio serif.
  large?: boolean;
  testID?: string;
}

// Claude's header: the menu on the left, the screen name in the middle, and
// search on the right where a screen has it.
export function RootHeader({ label, search, onBack, large = false, testID }: RootHeaderProps) {
  const { foreground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    row: { alignItems: 'center', flexDirection: 'row', minHeight: 44 },
    title: {
      ...theme.textVariants.headline,
      color: theme.colors.foreground,
      flex: 1,
      textAlign: 'center',
    },
    largeTitle: {
      color: theme.colors.foreground,
      fontFamily: fontFamilies.serifMedium,
      fontSize: 40,
      letterSpacing: -0.8,
      lineHeight: 42,
      paddingBottom: 18,
      paddingTop: 14,
    },
    spacer: { flex: 1 },
    side: { height: 44, width: 44 },
  }));
  const row = (
    <View style={styles.row} testID={large ? undefined : testID}>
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
      {large ? (
        <View style={styles.spacer} />
      ) : (
        <Text accessibilityRole="header" style={styles.title}>
          {label}
        </Text>
      )}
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
  if (!large) {
    return row;
  }
  return (
    <View testID={testID}>
      {row}
      <Text accessibilityRole="header" style={styles.largeTitle}>
        {label}
      </Text>
    </View>
  );
}
