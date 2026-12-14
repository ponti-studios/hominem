import { BottomSheetModal, BottomSheetScrollView } from '@expo/ui/community/bottom-sheet';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ChatReplyPicker,
  ChatReplyPrefsSection,
  type ChatReplyPickerKind,
} from '~/components/chat/chat-reply-prefs-section';
import { useAppTheme, useStyles } from '~/components/theme';
import t from '~/translations';

interface ChatSettingsSheetProps {
  visible: boolean;
  onClose: () => void;
}

// The chat settings sheet. Choosing a row opens that picker in the studio's shared picker sheet, the
// same one Thames opens. iOS can't show that sheet on top of this native one, so this one steps aside
// while the picker is up and comes back when it closes.
export function ChatSettingsSheet({ visible, onClose }: ChatSettingsSheetProps) {
  const insets = useSafeAreaInsets();
  const { border: borderDefault, background, foreground: textPrimary } = useAppTheme().colors;
  const styles = useStyles(() => ({
    sheetContent: { paddingHorizontal: 24 },
    stack: { gap: 24 },
    titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    sheetTitle: { fontSize: 24, fontWeight: '600' },
  }));
  const modalRef = useRef<BottomSheetModal>(null);
  const [kind, setKind] = useState<ChatReplyPickerKind>('model');
  const [pickerOpen, setPickerOpen] = useState(false);

  // True while this sheet is out of the way for a picker, so its dismissal is not a close.
  const steppedAside = useRef(false);

  const handleDismiss = useCallback(() => {
    if (steppedAside.current) {
      return;
    }
    setPickerOpen(false);
    onClose();
  }, [onClose]);

  const openPicker = useCallback((next: ChatReplyPickerKind) => {
    steppedAside.current = true;
    setKind(next);
    modalRef.current?.dismiss();
    setTimeout(() => setPickerOpen(true), 350);
  }, []);

  const closePicker = useCallback(() => {
    setPickerOpen(false);
    setTimeout(() => {
      steppedAside.current = false;
      modalRef.current?.present();
    }, 350);
  }, []);

  useEffect(() => {
    if (visible) {
      // Trigger is a chat actions menu item -- its
      // dismiss animation is still running when onPress fires, so presenting
      // the sheet right away just gets silently dropped by UIKit. Wait for
      // the menu to actually finish closing first.
      const timeout = setTimeout(() => {
        modalRef.current?.present();
      }, 100);
      return () => clearTimeout(timeout);
    }

    modalRef.current?.dismiss();
  }, [visible]);

  return (
    <>
      <BottomSheetModal
        ref={modalRef}
        enableDynamicSizing
        enablePanDownToClose
        handleIndicatorStyle={{ backgroundColor: borderDefault, width: 40, height: 4 }}
        backgroundStyle={{ backgroundColor: background }}
        onDismiss={handleDismiss}
      >
        <BottomSheetScrollView
          contentContainerStyle={[styles.sheetContent, { paddingBottom: insets.bottom + 24 }]}
        >
          <Animated.View entering={FadeIn.duration(180)} style={styles.stack}>
            <View style={styles.titleRow}>
              <Text style={[styles.sheetTitle, { color: textPrimary }]}>
                {t.chat.settings.title}
              </Text>
            </View>
            <ChatReplyPrefsSection onOpen={openPicker} />
          </Animated.View>
        </BottomSheetScrollView>
      </BottomSheetModal>
      <ChatReplyPicker kind={kind} visible={pickerOpen} onClose={closePicker} />
    </>
  );
}
