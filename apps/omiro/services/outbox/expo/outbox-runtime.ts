import { ChatClient } from '@hominem/chat/client';
import { xhrChatTransport } from '@hominem/chat/transport/xhr';
import { logger as telemetryLogger } from '@hominem/telemetry';

import { API_BASE_URL } from '~/constants';
import OmiroWatchBridge from '~/modules/watch-bridge';
import { authClient } from '~/services/auth/auth-client';
import {
  createChatTurnAdapter,
  type ChatTurnAcceptance,
  type ChatTurnTarget,
} from '~/services/chat/outbox/chat-turn-adapter';
import queryClient from '~/services/query-client';
import { createPhoneVoiceTurnPlugin } from '~/services/voice/outbox/phone-voice-turn-plugin';
import { transcribeRecording } from '~/services/voice/transcribe-recording';
import { createWatchChatTurnPlugin } from '~/services/watch/outbox/watch-chat-turn-plugin';

import { createOutboxContainer } from '../core/container';
import type { OutboxContainer } from '../core/types';
import { openOutboxDatabase } from './expo-sqlite-outbox-driver';
import { createFileOutboxAssets } from './file-outbox-assets';
import { registerOutboxClearHandler } from './outbox-session';
import { createSqliteOutboxStore } from './sqlite-outbox-store';

export interface OutboxRuntime {
  container: OutboxContainer;
}

interface AcceptedHandlerInput {
  target: ChatTurnTarget;
  acceptance: ChatTurnAcceptance;
}

type AcceptedHandler = (input: AcceptedHandlerInput) => void;

let acceptedHandler: AcceptedHandler | null = null;
let runtime: OutboxRuntime | null = null;

export function setOutboxAcceptedHandler(handler: AcceptedHandler | null) {
  acceptedHandler = handler;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const cookie = await authClient.getCookie();
  return cookie ? { cookie } : {};
}

function createRuntime(): OutboxRuntime {
  const container = createOutboxContainer({
    store: createSqliteOutboxStore(openOutboxDatabase()),
    assets: createFileOutboxAssets(),
    logger: {
      warn: (message, context) => telemetryLogger.warn(message, context),
      error: (message, context) => telemetryLogger.error(message, context),
    },
  });
  const chatClient = new ChatClient({
    baseUrl: API_BASE_URL,
    headers: getAuthHeaders,
    transport: xhrChatTransport(),
  });
  const chatTurns = createChatTurnAdapter({
    client: chatClient,
    queryClient,
    onAccepted: (input) => acceptedHandler?.(input),
  });

  container.register(
    createPhoneVoiceTurnPlugin({
      chatTurns,
      transcribe: transcribeRecording,
    }),
  );
  container.register(
    createWatchChatTurnPlugin({
      chatTurns,
      bridge: {
        completeRecording: (turnId) => OmiroWatchBridge.completeRecording(turnId),
        discardRecording: (turnId) => OmiroWatchBridge.discardRecording(turnId),
        endProcessing: (taskIdentifier) => OmiroWatchBridge.endProcessing(taskIdentifier),
      },
      transcribe: transcribeRecording,
    }),
  );
  registerOutboxClearHandler((accountId) => container.clearAccount(accountId));
  return { container };
}

export function getOutboxRuntime(): OutboxRuntime {
  if (!runtime) {
    runtime = createRuntime();
  }
  return runtime;
}
