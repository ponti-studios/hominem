import { View } from 'react-native';
import Reanimated from 'react-native-reanimated';

import { useAppTheme, useStyles } from '~/components/theme';
import { transition } from '~/components/theme/motion';
import { AppText } from '~/components/ui/app-text';

import { Button } from './button';
import AppIcon, { type IconName } from './icon';

interface EmptyStateProps {
  action?: { label: string; onPress: () => void };
  description?: string;
  icon?: IconName;
  title: string;
}

function EmptyState({ action, description, icon, title }: EmptyStateProps) {
  const colors = useAppTheme().colors;
  const styles = useStyles((theme) => ({
    container: { alignItems: 'center', flex: 1, justifyContent: 'center' },
    content: { alignItems: 'center', gap: 14, maxWidth: 340, paddingHorizontal: 32 },
    tile: {
      alignItems: 'center',
      borderCurve: 'continuous',
      backgroundColor: theme.colors.secondary,
      borderRadius: theme.borderRadii.md,
      height: 56,
      justifyContent: 'center',
      width: 56,
    },
    title: { marginTop: 8, textAlign: 'center' },
    description: { textAlign: 'center' },
  }));

  return (
    <Reanimated.View entering={transition.fadeInStandard} style={styles.container}>
      <View style={styles.content}>
        {icon ? (
          <View style={styles.tile}>
            <AppIcon name={icon} size={24} tintColor={colors.foreground} />
          </View>
        ) : null}
        <AppText variant="title2" style={styles.title}>
          {title}
        </AppText>
        {description ? (
          <AppText variant="callout" tone="mutedForeground" style={styles.description}>
            {description}
          </AppText>
        ) : null}
        {action ? <Button label={action.label} onPress={action.onPress} variant="primary" /> : null}
      </View>
    </Reanimated.View>
  );
}

export { EmptyState };
