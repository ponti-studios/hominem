import { BottomSheetModal, BottomSheetScrollView } from '@expo/ui/community/bottom-sheet';
import { useCallback, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatCostBreakdown } from '~/components/chat/chat-cost-breakdown';
import type { ChatReplyPickerKind } from '~/components/chat/chat-reply-prefs-section';
import {
  ChatPickerPage,
  ChatSettingsPage,
  ChatSheetHeader,
  ChatSourcesPage,
  useChatPickerTitle,
  type ChatSheetPage,
} from '~/components/chat/chat-sheet-pages';
import { useAppTheme, useStyles } from '~/components/theme';
import type { ActionMenuItem, ActionMenuSection } from '~/components/ui/action-menu';
import AppIcon from '~/components/ui/icon';
import t from '~/translations';

export type ChatActionsSheetHandle = { present: () => void };

export type ChatActionsItem = ActionMenuItem & { opens?: ChatSheetPage };
export type ChatActionsSection = Omit<ActionMenuSection, 'items'> & { items: ChatActionsItem[] };

type Page = 'menu' | ChatSheetPage | 'picker';

function PickerHeader({ kind, onBack }: { kind: ChatReplyPickerKind; onBack: () => void }) {
  return <ChatSheetHeader title={useChatPickerTitle(kind)} onBack={onBack} />;
}

export function ChatActionsSheet({
  ref,
  chatId,
  sections,
}: {
  ref: Ref<ChatActionsSheetHandle>;
  chatId: string;
  sections: ChatActionsSection[];
}) {
  const [page, setPage] = useState<Page>('menu');
  const [pickerKind, setPickerKind] = useState<ChatReplyPickerKind>('model');
  const modalRef = useRef<BottomSheetModal>(null);
  const pendingAction = useRef<(() => void) | null>(null);
  const { bottom, top } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { background, border, destructive } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    content: { paddingHorizontal: 16 },
    sectionTitle: {
      ...theme.textVariants.overline,
      color: theme.colors.mutedForeground,
      paddingHorizontal: 12,
      paddingTop: 12,
      paddingBottom: 4,
    },
    row: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: 12,
    },
    pressed: { backgroundColor: theme.colors.secondary },
    disabled: { opacity: 0.4 },
    label: { flex: 1, color: theme.colors.foreground, fontSize: 17, fontWeight: '600' },
    destructive: { color: theme.colors.destructive },
  }));

  useImperativeHandle(ref, () => ({ present: () => modalRef.current?.present() }), []);

  const dismiss = useCallback(() => {
    const action = pendingAction.current;
    pendingAction.current = null;
    setPage('menu');
    action?.();
  }, []);

  const select = (item: ChatActionsItem) => {
    if (item.opens) {
      setPage(item.opens);
      return;
    }
    pendingAction.current = item.onPress;
    modalRef.current?.dismiss();
  };

  const openPicker = (kind: ChatReplyPickerKind) => {
    setPickerKind(kind);
    setPage('picker');
  };

  return (
    <BottomSheetModal
      ref={modalRef}
      enableDynamicSizing
      enablePanDownToClose
      handleIndicatorStyle={{ backgroundColor: border, width: 40, height: 4 }}
      backgroundStyle={{ backgroundColor: background }}
      onDismiss={dismiss}
    >
      <BottomSheetScrollView
        style={{ maxHeight: height - top - 72 }}
        contentContainerStyle={[styles.content, { paddingBottom: bottom + 24 }]}
        testID="chat-actions-menu"
      >
        {page === 'settings' ? (
          <>
            <ChatSheetHeader title={t.chat.settings.title} onBack={() => setPage('menu')} />
            <ChatSettingsPage onOpenPicker={openPicker} />
          </>
        ) : null}
        {page === 'picker' ? (
          <>
            <PickerHeader kind={pickerKind} onBack={() => setPage('settings')} />
            <ChatPickerPage kind={pickerKind} onDone={() => setPage('settings')} />
          </>
        ) : null}
        {page === 'sources' ? (
          <>
            <ChatSheetHeader title={t.chat.sources.title} onBack={() => setPage('menu')} />
            <ChatSourcesPage chatId={chatId} />
          </>
        ) : null}
        {page === 'cost' ? (
          <>
            <ChatSheetHeader title={t.chat.cost.title} onBack={() => setPage('menu')} />
            <ChatCostBreakdown chatId={chatId} />
          </>
        ) : null}
        {page === 'menu' &&
          sections.map((section) => (
            <View key={section.key}>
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
                    pressed && styles.pressed,
                    item.disabled && styles.disabled,
                  ]}
                  testID={`chat-actions-menu-${item.key}`}
                >
                  <AppIcon
                    name={item.icon}
                    size={22}
                    tintColor={item.destructive ? destructive : undefined}
                  />
                  <Text style={[styles.label, item.destructive && styles.destructive]}>
                    {item.label}
                  </Text>
                  {item.isOn ? <AppIcon name="checkmark" size={18} /> : null}
                </Pressable>
              ))}
            </View>
          ))}
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}
