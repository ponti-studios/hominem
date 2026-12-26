import { Stack, useRouter } from 'expo-router';
import { View } from 'react-native';

import { useAppTheme, useStyles } from '~/components/theme';
import { AppText } from '~/components/ui/app-text';
import { Button } from '~/components/ui/button';
import AppIcon from '~/components/ui/icon';
import { Column } from '~/components/ui/layout';
import t from '~/translations';

export default function NotFoundScreen() {
  const router = useRouter();
  const { mutedForeground: textSecondary } = useAppTheme().colors;
  const styles = useStyles(() => ({
    content: { width: '100%', maxWidth: 360, alignItems: 'center', gap: 12 },
  }));

  return (
    <>
      <Stack.Screen options={{ title: t.errors.notFound.screenTitle }} />
      <Column fill align="center" justify="center" padding={24}>
        <View style={styles.content}>
          <AppIcon name="questionmark.circle" size={32} tintColor={textSecondary} />
          <AppText textAlign="center" variant="title1">
            {t.errors.notFound.title}
          </AppText>
          <AppText textAlign="center" variant="callout" tone="mutedForeground">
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
      </Column>
    </>
  );
}
