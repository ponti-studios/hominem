import { useCallback } from 'react';
import { FlatList, Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme, useStyles, withAlpha } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';
import AppIcon, { type IconName } from '~/components/ui/icon';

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
    sectionTitle: {
      ...theme.textVariants.overline,
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 4,
      color: theme.colors.mutedForeground,
    },
    row: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: 20,
    },
    rowPressed: { backgroundColor: theme.colors.secondary },
    rowDisabled: { opacity: 0.4 },
    label: { flex: 1, color: theme.colors.foreground, fontSize: 17, fontWeight: '600' },
    destructiveLabel: { color: theme.colors.destructive },
  }));
}

export function ActionMenu({ visible, onClose, sections, testID }: ActionMenuProps) {
  const { destructive } = useAppTheme().colors;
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
      <ActionMenuSection
        destructive={destructive}
        section={section}
        select={select}
        styles={styles}
        testID={testID}
      />
    ),
    [destructive, select, styles, testID],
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

function ActionMenuSection({
  destructive,
  section,
  select,
  styles,
  testID,
}: {
  destructive: string;
  section: ActionMenuSection;
  select: (item: ActionMenuItem) => void;
  styles: ReturnType<typeof useActionMenuStyles>;
  testID?: string;
}) {
  return (
    <View>
      {section.title ? <Text style={styles.sectionTitle}>{section.title}</Text> : null}
      {section.items.map((item) => (
        <Pressable
          accessibilityLabel={item.label}
          accessibilityRole="button"
          accessibilityState={{ disabled: item.disabled, selected: item.isOn }}
          disabled={item.disabled}
          key={item.key}
          onPress={() => select(item)}
          style={({ pressed }) => [
            styles.row,
            pressed && styles.rowPressed,
            item.disabled && styles.rowDisabled,
          ]}
          testID={testID ? `${testID}-${item.key}` : undefined}
        >
          <AppIcon
            name={item.icon}
            size={22}
            tintColor={item.destructive ? destructive : undefined}
          />
          <Text style={[styles.label, item.destructive && styles.destructiveLabel]}>
            {item.label}
          </Text>
          {item.isOn ? <AppIcon name="checkmark" size={18} /> : null}
        </Pressable>
      ))}
    </View>
  );
}
