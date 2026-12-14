import { ChatClient } from '@hominem/chat/client';
import { xhrChatTransport } from '@hominem/chat/transport/xhr';
import { logger } from '@hominem/telemetry';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { setSpeechEndedHandler, type SpeechEnded } from '~/components/media/audio-playback.service';
import { API_BASE_URL } from '~/constants';
import { useAuth } from '~/services/auth/auth-provider';
import { chatKeys } from '~/services/notes/query-keys';
import { toError } from '~/services/to-error';

const RETRY_AFTER_MS = 2_000;

// Tells the server how much of each spoken reply was heard, so it can keep the audio of one that
// was heard to the end and note the rest. Lives for the whole app, not one chat screen, because a
// reply keeps talking after you leave the chat it came from.
export function useSpeechHeardReporter() {
  const { getAuthHeaders } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    const client = new ChatClient({
      baseUrl: API_BASE_URL,
      headers: getAuthHeaders,
      transport: xhrChatTransport(),
    });
    const send = async (ended: SpeechEnded) => {
      const response = await client.reportSpeechHeard({
        chatId: ended.chatId,
        generationId: ended.generationId,
        report: ended.report,
      });
      // 404 is a reply the server no longer has; there is nothing to retry.
      if (!response.ok && response.status !== 404) {
        throw new Error(`speech report failed: ${response.status}`);
      }
      // The server stores the audio of a reply heard to the end before it answers 200, after the
      // message was already on screen. Reading the chat again is what gives it a speaker button.
      if (response.status === 200 && ended.report.heardToEnd) {
        void queryClient.invalidateQueries({ queryKey: chatKeys.messages(ended.chatId) });
      }
    };
    return setSpeechEndedHandler((ended) => {
      void send(ended)
        .catch(async () => {
          await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
          await send(ended);
        })
        .catch((error: unknown) => {
          // Best effort: a report that never arrives is recorded on the server as unreported.
          logger.warn('[speech-heard] report not delivered', { error: toError(error).message });
        });
    });
  }, [getAuthHeaders, queryClient]);
}
