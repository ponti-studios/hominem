import { View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { Row } from '~/components/ui/layout';

import { setSideDrawerOpen } from './side-drawer-store';

interface RootHeaderSearch {
  label: string;
  open: boolean;
  onPress: () => void;
  testID: string;
}

interface RootHeaderProps {
  label: string;
  search?: RootHeaderSearch;
  onBack?: () => void;
  testID?: string;
}

export function RootHeader({ label, search, onBack, testID }: RootHeaderProps) {
  const { foreground } = useAppTheme().colors;
  const styles = useStyles(() => ({
    side: { height: 44, width: 44 },
  }));
  return (
    <Row align="center" minHeight={44} testID={testID}>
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
      <AppText fill textAlign="center" variant="headline" accessibilityRole="header">
        {label}
      </AppText>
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
    </Row>
  );
}
