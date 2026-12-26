import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { Composer } from '~/components/composer/Composer';
import { ComposerDock, useComposerDockMetrics } from '~/components/composer/ComposerDock';
import { NewChatGreeting } from '~/components/home/NewChatGreeting';
import { NativeMenuButton } from '~/components/navigation/native-menu-button';
import { PendingOutboxTurns } from '~/components/outbox/PendingOutboxTurns';
import { useStyles } from '~/components/theme';
import { Column } from '~/components/ui/layout';
import {
  clearNewChatDraft,
  readNewChatDraft,
  writeNewChatDraft,
} from '~/services/navigation/launch-state';
import { getContentRoute } from '~/services/navigation/routes';

export function NewChatScreen() {
  const router = useRouter();
  const { seed } = useLocalSearchParams<{ seed?: string }>();
  const { restingInset } = useComposerDockMetrics();
  const initialMessage = seed?.trim() || readNewChatDraft();
  const styles = useStyles((theme) => ({
    container: { backgroundColor: theme.colors.background, flex: 1 },
  }));

  return (
    <View style={styles.container} testID="new-chat-screen">
      <Stack.Screen
        options={{
          headerShown: true,
          headerTransparent: false,
          title: '',
          headerLeft: () => <NativeMenuButton testID="new-chat-menu-button" />,
        }}
      />
      <Column fill>
        <NewChatGreeting />
      </Column>
      <ComposerDock restingInset={restingInset} testID="new-chat-composer-dock">
        <PendingOutboxTurns orderingKey="new-chat" />
        <Composer
          entryMode="chat"
          initialMessage={initialMessage}
          mode="inbox"
          onClearDraft={clearNewChatDraft}
          onDraftChange={writeNewChatDraft}
          onStartChatAccepted={(chatId) => router.replace(getContentRoute('chat', chatId))}
          presentation="new-chat"
        />
      </ComposerDock>
    </View>
  );
}
