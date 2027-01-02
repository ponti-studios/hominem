import type { ChatMessageItem } from '@hominem/chat';
import { Image } from 'expo-image';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { PressableRow } from '~/components/ui/pressable-row';
import t from '~/translations';

import type { ChatMessageStyles } from './chat-message.styles';

const MAX_ZOOM = 4;

function PhotoViewer({ onClose, url }: { onClose: () => void; url: string }) {
  const { top } = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const { foreground } = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    screen: { backgroundColor: theme.colors.background, flex: 1 },
    close: {
      backgroundColor: theme.colors.secondary,
      borderRadius: theme.borderRadii.pill,
      position: 'absolute',
      right: 16,
    },
  }));
  return (
    <Modal animationType="fade" onRequestClose={onClose} visible>
      <View style={styles.screen}>
        <ScrollView
          centerContent
          maximumZoomScale={MAX_ZOOM}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
        >
          <Image
            accessibilityLabel={t.chat.attachedPhotoA11y}
            contentFit="contain"
            source={{ uri: url }}
            style={{ height, width }}
            testID="chat-photo-viewer"
          />
        </ScrollView>
        <IconButton
          accessibilityLabel={t.chat.closePhotoA11y}
          onPress={onClose}
          size="md"
          style={[styles.close, { top: top + 8 }]}
          testID="chat-photo-close"
          variant="plain"
        >
          <AppIcon name="xmark" size={18} tintColor={foreground} />
        </IconButton>
      </View>
    </Modal>
  );
}

export function MessageAttachments({
  files,
  images,
  styles,
}: {
  files: ChatMessageItem['files'];
  images: ChatMessageItem['images'];
  styles: ChatMessageStyles;
}) {
  const { mutedForeground } = useAppTheme().colors;
  const [openUrl, setOpenUrl] = useState<string | null>(null);
  return (
    <>
      {images?.length ? (
        <View style={styles.imageRow}>
          {images.map((image) => (
            <Pressable
              accessibilityLabel={t.chat.attachedPhotoA11y}
              accessibilityRole="imagebutton"
              key={image.id}
              onPress={() => setOpenUrl(image.url)}
              testID={`chat-message-photo-${image.id}`}
            >
              <Image
                contentFit="cover"
                source={{ uri: image.url }}
                style={styles.image}
                testID={`chat-message-image-${image.id}`}
              />
            </Pressable>
          ))}
        </View>
      ) : null}
      {files?.map((file) => (
        <PressableRow
          accessibilityLabel={file.name}
          accessibilityRole="link"
          key={file.id}
          onPress={() => {
            void Linking.openURL(file.url).catch(() => Alert.alert(t.chat.fileOpenFailed));
          }}
          style={styles.file}
          testID={`chat-message-file-${file.id}`}
        >
          <AppIcon name="doc" size={16} tintColor={mutedForeground} />
          <AppText flexShrink={1} variant="subhead">
            {file.name}
          </AppText>
        </PressableRow>
      ))}
      {openUrl ? <PhotoViewer onClose={() => setOpenUrl(null)} url={openUrl} /> : null}
    </>
  );
}
