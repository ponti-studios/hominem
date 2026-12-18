import { logger } from '@hominem/telemetry';
import { randomUUID } from 'expo-crypto';
import { usePathname, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import {
  getPlaybackSnapshot,
  stopAudioReply,
  subscribePlayback,
  toggleAudioPause,
} from '~/components/media/audio-playback.service';
import {
  discardRecording,
  getRecordingCoreSnapshot,
  getRecordingSnapshot,
  isRecorderActive,
  subscribeRecording,
} from '~/components/media/audio.service';
import { useNetworkStatus } from '~/hooks/use-network-status';
import OmiroWatchBridge, {
  type WatchBridgeCommandEvent,
  type WatchBridgeRecordingEvent,
} from '~/modules/watch-bridge';
import { useActiveChat } from '~/services/chat';
import {
  cancelPhoneGeneration,
  getPhoneGeneration,
  subscribePhoneGeneration,
} from '~/services/chat/phone-generation-store';
import { useSidebar } from '~/services/inbox/use-sidebar';
import { NEW_CHAT_ROUTE, getContentRoute } from '~/services/navigation/routes';
import { useOutbox, useOutboxOperations } from '~/services/outbox/expo/outbox-provider';
import { requestPhoneRecordingStop } from '~/services/voice/recorder-command-store';

import {
  NEW_CHAT_TRANSCRIPT_TARGET,
  NEW_WATCH_CONVERSATION_ID,
  isNewChatPath,
  watchChatIdFromPath,
  watchTranscriptTarget,
  watchTurnGenerationId,
} from './watch-activity';
import { isBetweenTurns, isConversationCommand, parseWatchCommand } from './watch-commands';
import { buildWatchStatus, type WatchConversationSummary } from './watch-status';

function toTimestamp(value: string | null | undefined) {
  if (!value) {
    return undefined;
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function hasTranscript(payload: unknown): boolean {
  if (typeof payload !== 'object' || payload === null) {
    return false;
  }
  const transcript = Reflect.get(payload, 'transcript');
  return typeof transcript === 'string' && transcript.trim().length > 0;
}

function watchPhaseFor(
  operations: ReturnType<typeof useOutboxOperations>['operations'],
): 'transcribing' | 'thinking' | null {
  const pending = operations.filter(
    (operation) => operation.kind === 'watch-chat-turn' && operation.state !== 'delivered',
  );
  if (pending.length === 0) {
    return null;
  }
  return pending.some((operation) => !hasTranscript(operation.payload))
    ? 'transcribing'
    : 'thinking';
}

function watchErrorFor(
  operations: ReturnType<typeof useOutboxOperations>['operations'],
): string | null {
  const failed = operations.find(
    (operation) => operation.kind === 'watch-chat-turn' && operation.state === 'needs_attention',
  );
  return failed?.lastError ?? null;
}

export function WatchBridgeProvider() {
  const router = useRouter();
  const pathname = usePathname();
  const sidebar = useSidebar({ enabled: true });
  const { isOnline } = useNetworkStatus();
  const { accountId, container } = useOutbox();
  const { operations } = useOutboxOperations();
  const activeChatId = useMemo(() => watchChatIdFromPath(pathname), [pathname]);
  const activeChatQuery = useActiveChat(activeChatId);
  const generation = useSyncExternalStore(
    subscribePhoneGeneration,
    getPhoneGeneration,
    getPhoneGeneration,
  );
  const playback = useSyncExternalStore(
    subscribePlayback,
    getPlaybackSnapshot,
    getPlaybackSnapshot,
  );
  const recording = useSyncExternalStore(
    subscribeRecording,
    getRecordingCoreSnapshot,
    getRecordingCoreSnapshot,
  );
  const [processingError, setProcessingError] = useState<string | null>(null);
  const pathnameRef = useRef(pathname);
  const routerRef = useRef(router);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  const activeConversation = useMemo<WatchConversationSummary | null>(() => {
    if (isNewChatPath(pathname)) {
      return { id: NEW_WATCH_CONVERSATION_ID, title: 'New conversation' };
    }
    if (!activeChatId) {
      return null;
    }
    const activeItem = [...sidebar.pinned, ...sidebar.chats].find(
      (item) => item.kind === 'chat' && item.id === activeChatId,
    );
    const title =
      activeChatQuery.data?.title?.trim() || activeItem?.title?.trim() || 'New conversation';
    return { id: activeChatId, title };
  }, [activeChatId, activeChatQuery.data?.title, pathname, sidebar.chats, sidebar.pinned]);

  const recentConversations = useMemo<WatchConversationSummary[]>(() => {
    const byId = new Map<string, WatchConversationSummary>();
    for (const item of [...sidebar.pinned, ...sidebar.chats]) {
      if (item.kind !== 'chat') {
        continue;
      }
      const updatedAt = toTimestamp(item.updatedAt);
      byId.set(item.id, {
        id: item.id,
        title: item.title?.trim() || 'New conversation',
        ...(updatedAt !== undefined ? { updatedAt } : {}),
      });
    }
    return [...byId.values()].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  }, [sidebar.chats, sidebar.pinned]);

  const watchPhase = watchPhaseFor(operations);
  const watchError = watchErrorFor(operations);
  const statusError = processingError ?? watchError;

  const status = useMemo(
    () =>
      buildWatchStatus({
        activeConversation,
        recentConversations,
        generation:
          generation.chatId && generation.stage
            ? {
                chatId: generation.chatId,
                stage: generation.stage,
                ...(generation.error ? { error: generation.error } : {}),
              }
            : null,
        isPhoneRecording: isRecorderActive(recording.state),
        playback,
        isOnline,
        processingError: statusError,
        watchPhase,
        now: 0,
      }),
    [
      activeConversation,
      generation.chatId,
      generation.error,
      generation.stage,
      isOnline,
      playback,
      recentConversations,
      recording.state,
      statusError,
      watchPhase,
    ],
  );

  useEffect(() => {
    const payload: Record<string, unknown> = {
      ...status,
      revision: Date.now(),
    };
    OmiroWatchBridge.setStatus(payload);
  }, [status]);

  const handleCommand = useCallback((event: WatchBridgeCommandEvent) => {
    const command = parseWatchCommand(event.command);
    switch (command.kind) {
      case 'toggle-pause':
        toggleAudioPause();
        return;
      case 'stop-phone-recording':
        setProcessingError(null);
        requestPhoneRecordingStop();
        return;
      case 'recording-started': {
        setProcessingError(null);
        void cancelPhoneGeneration();
        stopAudioReply();
        const current = getRecordingSnapshot();
        if (current.ownerId && isRecorderActive(current.state)) {
          void discardRecording(current.ownerId, 'user-cancelled');
        }
        return;
      }
      case 'new-conversation':
      case 'switch-conversation': {
        if (!isConversationCommand(command)) {
          return;
        }
        const currentGeneration = getPhoneGeneration();
        const currentPlayback = getPlaybackSnapshot();
        const currentRecording = getRecordingSnapshot();
        const betweenTurns = isBetweenTurns({
          isPhoneRecording: isRecorderActive(currentRecording.state),
          playbackActive:
            currentPlayback.activeMessageId !== null &&
            (currentPlayback.playing || currentPlayback.paused === true),
          generationStage: currentGeneration.stage,
        });
        if (!betweenTurns) {
          return;
        }
        setProcessingError(null);
        if (command.kind === 'new-conversation') {
          routerRef.current.replace(NEW_CHAT_ROUTE);
          return;
        }
        if (!command.id) {
          return;
        }
        if (command.id === NEW_WATCH_CONVERSATION_ID) {
          routerRef.current.replace(NEW_CHAT_ROUTE);
          return;
        }
        routerRef.current.replace(getContentRoute('chat', command.id));
        break;
      }
      case 'recording-submitted':
      case 'delivery-queued':
      case 'delivery-transferring':
      case 'delivery-failed':
      case 'delivery-retry':
      case 'recording-failed':
      case 'recording-cancelled':
      case 'tap':
      case 'unknown':
        break;
    }
  }, []);

  const handleRecording = useCallback(
    (recordingEvent: WatchBridgeRecordingEvent) => {
      setProcessingError(null);
      const target = watchTranscriptTarget(pathnameRef.current);
      const turnId = recordingEvent.turnId ?? randomUUID();
      const generationId = watchTurnGenerationId(turnId) ?? randomUUID();
      const chatTarget =
        target === NEW_CHAT_TRANSCRIPT_TARGET
          ? { kind: 'new-chat' as const }
          : { kind: 'chat' as const, chatId: target };
      const orderingKey = target === NEW_CHAT_TRANSCRIPT_TARGET ? 'new-chat' : `chat:${target}`;

      void container
        .enqueue({
          accountId,
          kind: 'watch-chat-turn',
          idempotencyKey: `watch:${turnId}`,
          orderingKey,
          payload: {
            turnId,
            ...(recordingEvent.taskIdentifier
              ? { taskIdentifier: recordingEvent.taskIdentifier }
              : {}),
            target: chatTarget,
            generationId,
          },
          assets: [{ storage: 'external', ref: recordingEvent.uri, name: `watch-${turnId}.m4a` }],
        })
        .then(() => {
          if (target === NEW_CHAT_TRANSCRIPT_TARGET) {
            if (!isNewChatPath(pathnameRef.current)) {
              routerRef.current.replace(NEW_CHAT_ROUTE);
            }
            return;
          }
          if (watchChatIdFromPath(pathnameRef.current) !== target) {
            routerRef.current.replace(getContentRoute('chat', target));
          }
        })
        .catch((error: unknown) => {
          logger.error('[watch-bridge] queuing Watch recording failed', {
            error: error instanceof Error ? error.message : String(error),
          });
          setProcessingError('Omiro couldn’t save that Watch recording.');
          if (recordingEvent.taskIdentifier) {
            OmiroWatchBridge.endProcessing(recordingEvent.taskIdentifier);
          }
        });
    },
    [accountId, container],
  );

  useEffect(() => {
    OmiroWatchBridge.activate();
    const commandSubscription = OmiroWatchBridge.addListener('onCommand', handleCommand);
    const recordingSubscription = OmiroWatchBridge.addListener('onRecording', handleRecording);
    return () => {
      commandSubscription.remove();
      recordingSubscription.remove();
    };
  }, [handleCommand, handleRecording]);

  return null;
}
