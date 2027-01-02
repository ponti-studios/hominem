import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { fontFamilies, useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import t from '~/translations';

const COPIED_MS = 2000;

export function ChatCodeBlock({ code, language }: { code: string; language?: string }) {
  const { mutedForeground } = useAppTheme().colors;
  const [copied, setCopied] = useState(false);
  const styles = useStyles((theme) => ({
    block: {
      backgroundColor: theme.colors.popover,
      borderCurve: 'continuous',
      borderRadius: theme.borderRadii.lg,
      marginBottom: 10,
    },
    header: {
      alignItems: 'center',
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingLeft: 12,
      paddingRight: 4,
      paddingTop: 2,
    },
    code: {
      color: theme.colors.foreground,
      fontFamily: fontFamilies.mono,
      fontSize: 14,
      lineHeight: 21,
      paddingBottom: 12,
      paddingHorizontal: 12,
    },
  }));

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    await Clipboard.setStringAsync(code);
    setCopied(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }

  return (
    <View style={styles.block}>
      <View style={styles.header}>
        <AppText tone="mutedForeground" variant="caption1">
          {language || t.chat.code.label}
        </AppText>
        <IconButton
          accessibilityLabel={copied ? t.chat.code.copied : t.chat.code.copy}
          onPress={() => {
            void copy().catch(() => undefined);
          }}
          size="md"
          testID="chat-code-copy"
          variant="plain"
        >
          <AppIcon
            name={copied ? 'checkmark' : 'doc.on.doc'}
            size={16}
            tintColor={mutedForeground}
          />
        </IconButton>
      </View>
      <Text selectable style={styles.code}>
        {code}
      </Text>
    </View>
  );
}
