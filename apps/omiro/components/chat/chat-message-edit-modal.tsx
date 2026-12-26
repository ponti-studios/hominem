import { Text, View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { Button } from '~/components/ui/button';
import { Row, Column } from '~/components/ui/layout';
import { ModalOverlay } from '~/components/ui/modal-overlay';
import { Surface } from '~/components/ui/surface';
import { TextField } from '~/components/ui/text-field';
import t from '~/translations';

export function MessageEditModal({
  visible,
  draftMessage,
  content,
  onChangeDraft,
  onCancel,
  onSave,
}: {
  visible: boolean;
  draftMessage: string;
  content: string;
  onChangeDraft: (value: string) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { foreground: textPrimary, background } = useAppTheme().colors;
  const { borderRadii } = useAppTheme();
  const styles = useStyles(() => ({
    modalContainer: { paddingHorizontal: 20, width: '100%' },
    modalCard: { gap: 14, padding: 20, width: '100%' },
  }));

  return (
    <ModalOverlay
      visible={visible}
      onClose={onCancel}
      dismissOnBackdropPress={false}
      position="center"
    >
      <View style={styles.modalContainer}>
        <Surface radius="2xl" style={styles.modalCard}>
          <Text style={{ color: textPrimary, fontSize: 20, fontWeight: '600' }}>
            {t.chat.messageEdit.title}
          </Text>
          <TextField
            multiline
            value={draftMessage}
            onChangeText={onChangeDraft}
            placeholder={t.chat.messageEdit.placeholder}
            selectionColor={textPrimary}
            cursorColor={textPrimary}
            style={{
              borderRadius: borderRadii.xl,
              borderWidth: 0,
              fontSize: 16,
              minHeight: 90,
              paddingHorizontal: 16,
              paddingVertical: 12,
              textAlignVertical: 'top',
              backgroundColor: background,
              color: textPrimary,
            }}
          />
          <Row gap={8}>
            <Column fill>
              <Button label={t.chat.messageEdit.cancel} onPress={onCancel} variant="secondary" />
            </Column>
            <Column fill>
              <Button
                label={t.chat.messageEdit.save}
                onPress={onSave}
                disabled={!draftMessage.trim() || draftMessage === content}
                variant="primary"
              />
            </Column>
          </Row>
        </Surface>
      </View>
    </ModalOverlay>
  );
}
