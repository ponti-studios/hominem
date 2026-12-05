import type { SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStyles } from '~/components/theme';
import { IconButton, Surface } from '~/components/ui';
import AppIcon from '~/components/ui/icon';

type IconName = SymbolViewProps['name'];

interface FloatingHeaderProps {
  left?: ReactNode;
  right?: ReactNode;
  // Sit over the content instead of above it: the screen's scroll view runs under a solid bar.
  // The screen pads its content by `useFloatingHeaderHeight()` so the first row starts clear of it.
  overlay?: boolean;
}

const BAR_PADDING_TOP = 4;
const BAR_PADDING_BOTTOM = 8;
const BUTTON_SIZE = 48;

export function useFloatingHeaderHeight() {
  const { top } = useSafeAreaInsets();
  return top + BAR_PADDING_TOP + BUTTON_SIZE + BAR_PADDING_BOTTOM;
}

// The detail screens' top bar: a back or close button on the left and the
// screen's actions on the right.
export function FloatingHeader({ left, right, overlay = false }: FloatingHeaderProps) {
  const { top } = useSafeAreaInsets();
  const styles = useStyles((theme) => ({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingTop: top + BAR_PADDING_TOP,
      paddingBottom: BAR_PADDING_BOTTOM,
    },
    overlayBar: {
      position: 'absolute',
      top: 0,
      right: 0,
      left: 0,
      zIndex: 10,
      backgroundColor: theme.colors.background,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
  }));
  return (
    <View pointerEvents="box-none" style={overlay ? styles.overlayBar : undefined}>
      <View style={styles.bar}>
        <View>{left}</View>
        <View>{right}</View>
      </View>
    </View>
  );
}

interface FloatingIconButtonProps {
  accessibilityLabel: string;
  icon: IconName;
  onPress: () => void;
  testID?: string;
}

// One 48pt floating square -- the back / close button.
export function FloatingCircleButton({
  accessibilityLabel,
  icon,
  onPress,
  testID,
}: FloatingIconButtonProps) {
  return (
    <IconButton
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      size="lg"
      testID={testID}
      variant="floating"
    >
      <AppIcon name={icon} size={22} />
    </IconButton>
  );
}

// A floating bar that groups the screen's action buttons (and any status chip).
export function FloatingActionPill({ children }: { children: ReactNode }) {
  const styles = useStyles(() => ({
    pill: { flexDirection: 'row', alignItems: 'center', height: 48, paddingHorizontal: 4 },
  }));
  return <Surface style={styles.pill}>{children}</Surface>;
}

export function FloatingPillButton({
  accessibilityLabel,
  icon,
  onPress,
  testID,
}: FloatingIconButtonProps) {
  return (
    <IconButton
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      size="lg"
      testID={testID}
      variant="plain"
    >
      <AppIcon name={icon} size={22} />
    </IconButton>
  );
}
