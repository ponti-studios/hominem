import { useCallback } from 'react';
import { FlatList, Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useStyles, withAlpha } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';
import type { IconName } from '~/components/ui/icon';
import { MenuSection } from '~/components/ui/menu-section';

export interface ActionMenuItem {
  key: string;
  label: string;
  icon: IconName;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
  isOn?: boolean;
}

export interface ActionMenuSection {
  key: string;
  title?: string;
  items: ActionMenuItem[];
}

interface ActionMenuProps {
  visible: boolean;
  onClose: () => void;
  sections: ActionMenuSection[];
  testID?: string;
}

function useActionMenuStyles() {
  const { top } = useSafeAreaInsets();
  return useStyles((theme) => ({
    backdrop: { flex: 1, backgroundColor: withAlpha(theme.colors.overlayScrim, 0.45) },
    card: {
      position: 'absolute',
      right: 16,
      top: top + 60,
      width: 250,
      maxHeight: '70%',
      borderRadius: borderRadii.xl,
      paddingBottom: 8,
      overflow: 'hidden',
      backgroundColor: theme.colors.popover,
      boxShadow: theme.shadows.float,
    },
  }));
}

export function ActionMenu({ visible, onClose, sections, testID }: ActionMenuProps) {
  const styles = useActionMenuStyles();

  const select = useCallback(
    (item: ActionMenuItem) => {
      onClose();
      setTimeout(item.onPress, 220);
    },
    [onClose],
  );
  const renderSection = useCallback(
    ({ item: section }: { item: ActionMenuSection }) => (
      <MenuSection inset={20} onSelect={select} section={section} testID={testID} />
    ),
    [select, testID],
  );

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <Pressable
        accessibilityLabel="Close menu"
        onPress={onClose}
        style={styles.backdrop}
        testID={testID ? `${testID}-backdrop` : undefined}
      />
      <View style={styles.card} testID={testID}>
        <FlatList
          bounces={false}
          data={sections}
          keyExtractor={(section) => section.key}
          renderItem={renderSection}
        />
      </View>
    </Modal>
  );
}
