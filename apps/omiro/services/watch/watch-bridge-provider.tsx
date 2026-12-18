import { logger } from '@hominem/telemetry';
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
import { requestPhoneRecordingStop } from '~/services/voice/recorder-command-store';
import { transcribeRecording } from '~/services/voice/transcribe-recording';

import {
  NEW_WATCH_CONVERSATION_ID,
  isNewChatPath,
  watchChatIdFromPath,
  watchTranscriptTarget,
} from './watch-activity';
import { isBetweenTurns, isConversationCommand, parseWatchCommand } from './watch-commands';
import { buildWatchStatus, type WatchConversationSummary } from './watch-status';
import {
  NEW_CHAT_TRANSCRIPT_TARGET,
  enqueueWatchTranscript,
  getWatchTranscriptState,
  subscribeWatchTranscripts,
} from './watch-transcript-store';

function toTimestamp(value: string | null | undefined) {
  if (!value) {
    return undefined;
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? undefined : parsed;
}

/**
 * Phone side of the Apple Watch link: publishes the current chat/playback state to WatchConnectivity,
 * turns Watch commands into navigation/interrupt/pause actions, and transcribes recorded Watch clips
 * into the existing chat send path. Lives inside the unlocked protected shell so it only runs for
 * the signed-in account.
 */
export function WatchBridgeProvider() {
  const router = useRouter();
  const pathname = usePathname();
  const sidebar = useSidebar({ enabled: true });
  const { isOnline } = useNetworkStatus();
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
  const [transcribingWatch, setTranscribingWatch] = useState(false);
  const watchTranscripts = useSyncExternalStore(
    subscribeWatchTranscripts,
    getWatchTranscriptState,
    getWatchTranscriptState,
  );
  const pathnameRef = useRef(pathname);
  const routerRef = useRef(router);
  const recordingQueueRef = useRef(Promise.resolve());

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

  const queuedWatchTranscripts = useMemo(
    () => Object.values(watchTranscripts).some((queue) => queue.length > 0),
    [watchTranscripts],
  );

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
        processingError,
        watchPhase: transcribingWatch ? 'transcribing' : queuedWatchTranscripts ? 'thinking' : null,
        now: 0,
      }),
    [
      activeConversation,
      generation.chatId,
      generation.error,
      generation.stage,
      isOnline,
      playback,
      processingError,
      queuedWatchTranscripts,
      recentConversations,
      recording.state,
      transcribingWatch,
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

  const handleRecording = useCallback((recordingEvent: WatchBridgeRecordingEvent) => {
    recordingQueueRef.current = recordingQueueRef.current
      .then(async () => {
        setProcessingError(null);
        setTranscribingWatch(true);
        try {
          const result = await transcribeRecording(recordingEvent.uri);
          const transcript = result.rawText.trim();
          if (!transcript) {
            setProcessingError('Omiro didn’t catch any words in that recording.');
            if (recordingEvent.turnId) {
              OmiroWatchBridge.completeRecording(recordingEvent.turnId);
            }
            if (recordingEvent.taskIdentifier) {
              OmiroWatchBridge.endProcessing(recordingEvent.taskIdentifier);
            }
            return;
          }
          const target = watchTranscriptTarget(pathnameRef.current);
          const entryId = recordingEvent.turnId ?? `watch-${Date.now().toString(36)}`;
          enqueueWatchTranscript(target, {
            id: entryId,
            turnId: recordingEvent.turnId ?? entryId,
            transcript,
            ...(recordingEvent.taskIdentifier
              ? { taskIdentifier: recordingEvent.taskIdentifier }
              : {}),
          });
          if (target === NEW_CHAT_TRANSCRIPT_TARGET && !isNewChatPath(pathnameRef.current)) {
            routerRef.current.replace(NEW_CHAT_ROUTE);
          } else if (
            target !== NEW_CHAT_TRANSCRIPT_TARGET &&
            watchChatIdFromPath(pathnameRef.current) !== target
          ) {
            routerRef.current.replace(getContentRoute('chat', target));
          }
        } catch (error) {
          logger.error('[watch-bridge] transcribing Watch recording failed', {
            error: error instanceof Error ? error.message : String(error),
          });
          setProcessingError('Omiro couldn’t transcribe that Watch recording.');
          if (recordingEvent.turnId) {
            OmiroWatchBridge.completeRecording(recordingEvent.turnId);
          }
          if (recordingEvent.taskIdentifier) {
            OmiroWatchBridge.endProcessing(recordingEvent.taskIdentifier);
          }
        } finally {
          setTranscribingWatch(false);
        }
      })
      .catch((error: unknown) => {
        logger.error('[watch-bridge] Watch recording handler failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      });
  }, []);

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
