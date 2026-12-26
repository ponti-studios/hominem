import { memo, useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { fontFamilies, useAppTheme, withAlpha } from '~/components/theme';
import { TextField } from '~/components/ui/text-field';
import t from '~/translations';

import type { ComposerProps } from './composer.types';
import { getComposerSubmissionConfig } from './composerSubmission.helpers';
import type { ComposerMessageStore } from './useComposerMessageStore';
import { useComposerMessageStore } from './useComposerMessageStore';
import { COMPOSER_INPUT_PADDING, COMPOSER_LINE_HEIGHT } from './useComposerWrap';

const MAX_MESSAGE_LENGTH = 8000;
const LENGTH_WARNING_THRESHOLD = MAX_MESSAGE_LENGTH - 200;
const ONE_LINE_HEIGHT = COMPOSER_LINE_HEIGHT + COMPOSER_INPUT_PADDING;
const MAX_HEIGHT = COMPOSER_LINE_HEIGHT * 9 + COMPOSER_INPUT_PADDING;

interface ComposerInputProps {
  composerProps: ComposerProps;
  messageStore: ComposerMessageStore;
  onFocus: () => void;
  onBlur: () => void;
  onChangeMessage: (message: string) => void;
  onContentHeight: (height: number) => void;
  expandedHeight: number | undefined;
}

function ComposerInputComponent({
  composerProps,
  messageStore,
  onFocus,
  onBlur,
  onChangeMessage,
  onContentHeight,
  expandedHeight,
}: ComposerInputProps) {
  const message = useComposerMessageStore(messageStore, (value) => value);
  const { destructive, foreground } = useAppTheme().colors;
  const handleChangeMessage = useCallback(
    (text: string) =>
      onChangeMessage(text.length > MAX_MESSAGE_LENGTH ? text.slice(0, MAX_MESSAGE_LENGTH) : text),
    [onChangeMessage],
  );

  const presentation = getComposerSubmissionConfig(composerProps);

  return (
    <View style={styles.container}>
      <TextField
        value={message}
        onChangeText={handleChangeMessage}
        placeholder={presentation.placeholder}
        testID={presentation.inputTestID}
        onFocus={onFocus}
        onBlur={onBlur}
        multiline
        focusBorder={false}
        onContentSizeChange={(event) => onContentHeight(event.nativeEvent.contentSize.height)}
        cursorColor={foreground}
        placeholderTextColor={withAlpha(foreground, 0.55)}
        selectionColor={withAlpha(foreground, 0.35)}
        style={{
          borderRadius: 0,
          borderWidth: 0,
          color: foreground,
          fontFamily: fontFamilies.sans,
          fontSize: 17,
          fontWeight: '500',
          height: expandedHeight ?? (message ? undefined : ONE_LINE_HEIGHT),
          lineHeight: COMPOSER_LINE_HEIGHT,
          maxHeight: expandedHeight ?? MAX_HEIGHT,
          minHeight: 0,
          paddingHorizontal: 0,
          paddingVertical: COMPOSER_INPUT_PADDING / 2,
        }}
      />
      {message.length >= LENGTH_WARNING_THRESHOLD ? (
        <Text
          accessibilityLabel={t.chat.input.messageTooLongA11y}
          style={{
            alignSelf: 'flex-end',
            color: message.length >= MAX_MESSAGE_LENGTH ? destructive : withAlpha(foreground, 0.6),
            fontSize: 11,
          }}
        >
          {message.length}/{MAX_MESSAGE_LENGTH}
        </Text>
      ) : null}
    </View>
  );
}

export const ComposerInput = memo(ComposerInputComponent);

const styles = StyleSheet.create({
  container: { gap: 8 },
});
