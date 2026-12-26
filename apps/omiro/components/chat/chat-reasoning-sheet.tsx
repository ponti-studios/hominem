import { BottomSheetModal, BottomSheetScrollView } from '@expo/ui/community/bottom-sheet';
import { useEffect, useMemo, useRef } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import t from '~/translations';

export function ChatReasoningSheet({
  reasoning,
  onClose,
}: {
  reasoning: string;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { background, border } = useAppTheme().colors;
  const styles = useStyles(() => ({
    content: { gap: 16, paddingHorizontal: 24 },
    body: { opacity: 0.85 },
  }));
  const modalRef = useRef<BottomSheetModal>(null);
  const snapPoints = useMemo(() => ['60%', '90%'], []);

  useEffect(() => {
    modalRef.current?.present();
  }, []);

  return (
    <BottomSheetModal
      ref={modalRef}
      snapPoints={snapPoints}
      enablePanDownToClose
      handleIndicatorStyle={{ backgroundColor: border, width: 40, height: 4 }}
      backgroundStyle={{ backgroundColor: background }}
      onDismiss={onClose}
    >
      <BottomSheetScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 24 }]}
      >
        <AppText variant="title1">{t.chat.reasoning.title}</AppText>
        <AppText variant="mono" selectable style={styles.body}>
          {reasoning}
        </AppText>
        <Button
          label={t.chat.reasoning.done}
          onPress={() => modalRef.current?.dismiss()}
          variant="secondary"
        />
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}
