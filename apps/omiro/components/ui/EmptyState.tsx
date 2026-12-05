import type { SFSymbol } from 'expo-symbols';
import { Text, View } from 'react-native';
import Reanimated, { FadeIn } from 'react-native-reanimated';

import { fontFamilies, useAppTheme, useStyles } from '~/components/theme';

import { Button } from './button';
import AppIcon from './icon';

interface EmptyStateProps {
  action?: { label: string; onPress: () => void };
  description?: string;
  sfSymbol?: SFSymbol;
  title: string;
}

// The one empty / error / "gone" surface: a quiet icon tile, a title, a short
// line of help, and at most one primary action.
function EmptyState({ action, description, sfSymbol, title }: EmptyStateProps) {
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
    title: {
      color: theme.colors.foreground,
      fontFamily: fontFamilies.sans,
      fontSize: 20,
      fontWeight: '600',
      marginTop: 8,
      textAlign: 'center',
    },
    description: {
      color: theme.colors.mutedForeground,
      fontFamily: fontFamilies.sans,
      fontSize: 16,
      lineHeight: 22,
      textAlign: 'center',
    },
  }));

  return (
    <Reanimated.View entering={FadeIn.duration(280)} style={styles.container}>
      <View style={styles.content}>
        {sfSymbol ? (
          <View style={styles.tile}>
            <AppIcon name={sfSymbol} size={24} tintColor={colors.foreground} />
          </View>
        ) : null}
        <Text style={styles.title}>{title}</Text>
        {description ? <Text style={styles.description}>{description}</Text> : null}
        {action ? <Button label={action.label} onPress={action.onPress} variant="primary" /> : null}
      </View>
    </Reanimated.View>
  );
}

export { EmptyState };
