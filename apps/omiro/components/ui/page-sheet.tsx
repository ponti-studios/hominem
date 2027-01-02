import type { ReactNode } from 'react';
import { Modal, View } from 'react-native';

import { useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { PressableScale } from '~/components/ui/pressable-scale';

/** A word as a button, for the end of a header. */
export function TextAction({
  disabled = false,
  label,
  onPress,
  testID,
}: {
  disabled?: boolean;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const styles = useStyles(() => ({
    action: {
      alignItems: 'flex-end',
      justifyContent: 'center',
      minHeight: 44,
      paddingHorizontal: 8,
    },
  }));
  return (
    <PressableScale
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={styles.action}
      testID={testID}
    >
      <AppText numberOfLines={1} tone="primaryText" variant="headline">
        {label}
      </AppText>
    </PressableScale>
  );
}

/** A system sheet with a title, a close button and, when there is something to confirm, an action. */
export function PageSheet({
  action,
  children,
  onClose,
  testID,
  title,
  visible,
}: {
  action?: { label: string; onPress: () => void };
  children: ReactNode;
  onClose: () => void;
  testID: string;
  title: string;
  visible: boolean;
}) {
  const styles = useStyles((theme) => ({
    sheet: { backgroundColor: theme.colors.background, flex: 1 },
    header: {
      alignItems: 'center',
      flexDirection: 'row',
      gap: 8,
      paddingBottom: 10,
      paddingHorizontal: 12,
      paddingTop: 14,
    },
    side: { minWidth: 72 },
    title: { flex: 1 },
  }));
  return (
    <Modal
      allowSwipeDismissal
      animationType="slide"
      onRequestClose={onClose}
      presentationStyle="pageSheet"
      visible={visible}
    >
      <View style={styles.sheet} testID={testID}>
        <View style={styles.header}>
          <View style={styles.side}>
            <IconButton
              accessibilityLabel="Close"
              onPress={onClose}
              size="md"
              testID={`${testID}-close`}
              variant="plain"
            >
              <AppIcon name="xmark" size={20} />
            </IconButton>
          </View>
          <AppText
            accessibilityRole="header"
            numberOfLines={1}
            style={styles.title}
            textAlign="center"
            variant="headline"
          >
            {title}
          </AppText>
          <View style={styles.side}>
            {action ? <TextAction {...action} testID={`${testID}-action`} /> : null}
          </View>
        </View>
        {children}
      </View>
    </Modal>
  );
}
