import React from 'react';
import { Pressable } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import { Row } from '~/components/ui/layout';
import { Surface } from '~/components/ui/surface';
import t from '~/translations';

interface InlineErrorBannerProps {
  message: string;
  onDismiss: () => void;
  onRetry?: () => void;
}

export function InlineErrorBanner({ message, onDismiss, onRetry }: InlineErrorBannerProps) {
  const theme = useAppTheme();
  const styles = useStyles(() => ({
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      paddingLeft: 12,
      paddingRight: 4,
      paddingVertical: 4,
    },
    message: { flex: 1 },
    retry: { fontWeight: '600' },
  }));

  return (
    <Surface
      radius="xl"
      shadow={false}
      style={[styles.banner, { borderCurve: 'continuous', boxShadow: theme.shadows.md }]}
    >
      <AppText variant="footnote" tone="destructive" style={styles.message}>
        {message}
      </AppText>
      <Row gap={4} align="center">
        {onRetry ? (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={onRetry}>
            <AppText variant="footnote" tone="primaryText" style={styles.retry}>
              {t.inboxComposer.composer.retry}
            </AppText>
          </Pressable>
        ) : null}
        <IconButton
          accessibilityLabel={t.inboxComposer.composer.dismissErrorHint}
          onPress={onDismiss}
        >
          <AppIcon name="xmark" size={20} />
        </IconButton>
      </Row>
    </Surface>
  );
}
