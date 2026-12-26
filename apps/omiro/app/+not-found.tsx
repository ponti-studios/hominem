import { Stack, useRouter } from 'expo-router';
import { View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import AppIcon from '~/components/ui/icon';
import t from '~/translations';

export default function NotFoundScreen() {
  const router = useRouter();
  const { mutedForeground: textSecondary } = useAppTheme().colors;
  const styles = useStyles(() => ({
    container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
    content: { width: '100%', maxWidth: 360, alignItems: 'center', gap: 12 },
    title: { textAlign: 'center' },
    message: { textAlign: 'center' },
  }));

  return (
    <>
      <Stack.Screen options={{ title: t.errors.notFound.screenTitle }} />
      <View style={styles.container}>
        <View style={styles.content}>
          <AppIcon name="questionmark.circle" size={32} tintColor={textSecondary} />
          <AppText variant="title1" style={styles.title}>
            {t.errors.notFound.title}
          </AppText>
          <AppText variant="callout" tone="mutedForeground" style={styles.message}>
            {t.errors.notFound.message}
          </AppText>
          <Button
            label={t.errors.notFound.returnToRoot}
            onPress={() => {
              router.replace('/');
            }}
            variant="primary"
          />
        </View>
      </View>
    </>
  );
}
