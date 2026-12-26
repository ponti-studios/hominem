import { View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import AppIcon from '~/components/ui/icon';
import t from '~/translations';

interface StreamLoadErrorProps {
  onRetry: () => void;
}

export function StreamLoadError({ onRetry }: StreamLoadErrorProps) {
  const { destructiveSubtle, foreground } = useAppTheme().colors;
  const styles = useStyles(() => ({
    container: { alignItems: 'center', gap: 14, paddingHorizontal: 36, paddingTop: 72 },
    tile: {
      alignItems: 'center',
      backgroundColor: destructiveSubtle,
      borderCurve: 'continuous',
      borderRadius: borderRadii.md,
      height: 120,
      justifyContent: 'center',
      transform: [{ rotate: '-6deg' }],
      width: 120,
    },
    title: { marginTop: 8, textAlign: 'center' },
    description: { maxWidth: 290, textAlign: 'center' },
  }));

  return (
    <View style={styles.container} testID="stream-load-error">
      <View style={styles.tile}>
        <AppIcon name="wifi.exclamationmark" size={48} tintColor={foreground} />
      </View>
      <AppText variant="title1" style={styles.title}>
        {t.stream.loadError.title}
      </AppText>
      <AppText variant="callout" tone="mutedForeground" style={styles.description}>
        {t.stream.loadError.description}
      </AppText>
      <Button label={t.stream.loadError.retry} onPress={onRetry} variant="primary" />
    </View>
  );
}
