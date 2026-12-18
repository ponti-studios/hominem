import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Alert, View } from 'react-native';

import { Composer } from '~/components/composer/Composer';
import { ComposerDock, useComposerDockMetrics } from '~/components/composer/ComposerDock';
import { NewChatGreeting } from '~/components/home/NewChatGreeting';
import { NativeMenuButton } from '~/components/navigation/native-menu-button';
import { useStyles } from '~/components/theme';
import { normalizeChatTitle, useStartChat } from '~/services/chat';
import {
  clearNewChatDraft,
  readNewChatDraft,
  writeNewChatDraft,
} from '~/services/navigation/launch-state';
import { getContentRoute } from '~/services/navigation/routes';
import { useWatchTranscriptSender } from '~/services/watch/use-watch-transcript-sender';
import { watchTurnGenerationId } from '~/services/watch/watch-activity';
import {
  NEW_CHAT_TRANSCRIPT_TARGET,
  type PendingWatchTranscript,
} from '~/services/watch/watch-transcript-store';

function WatchNewChatTranscriptHandler() {
  const router = useRouter();
  const { startChat } = useStartChat();
  const send = useCallback(
    async (entry: PendingWatchTranscript) => {
      const generationId = watchTurnGenerationId(entry.turnId);
      await startChat({
        title: normalizeChatTitle(entry.transcript),
        message: entry.transcript,
        responseModality: 'audio',
        ...(generationId ? { generationId } : {}),
        onAccepted: (event) => {
          router.replace(getContentRoute('chat', event.payload.chatId));
        },
      });
    },
    [router, startChat],
  );
  const handleSendFailure = useCallback((_entry: PendingWatchTranscript, error: unknown) => {
    Alert.alert(
      'Could not start chat',
      error instanceof Error ? error.message : 'Please try again.',
    );
  }, []);
  useWatchTranscriptSender(NEW_CHAT_TRANSCRIPT_TARGET, send, handleSendFailure);
  return null;
}

export function NewChatScreen() {
  const router = useRouter();
  const { seed } = useLocalSearchParams<{ seed?: string }>();
  const { restingInset } = useComposerDockMetrics();
  const initialMessage = seed?.trim() || readNewChatDraft();
  const styles = useStyles((theme) => ({
    container: { backgroundColor: theme.colors.background, flex: 1 },
    content: { flex: 1 },
  }));

  return (
    <View style={styles.container} testID="new-chat-screen">
      <WatchNewChatTranscriptHandler />
      <Stack.Screen
        options={{
          headerShown: true,
          headerTransparent: false,
          title: '',
          headerLeft: () => <NativeMenuButton testID="new-chat-menu-button" />,
        }}
      />
      <View style={styles.content}>
        <NewChatGreeting />
      </View>
      <ComposerDock restingInset={restingInset} testID="new-chat-composer-dock">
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
