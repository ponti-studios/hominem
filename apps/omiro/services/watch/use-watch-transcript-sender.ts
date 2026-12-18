import { logger } from '@hominem/telemetry';
import { useEffect, useRef, useSyncExternalStore } from 'react';

import OmiroWatchBridge from '~/modules/watch-bridge';

import {
  getWatchTranscriptState,
  subscribeWatchTranscripts,
  takeWatchTranscript,
  type PendingWatchTranscript,
} from './watch-transcript-store';

const EMPTY_QUEUE: PendingWatchTranscript[] = [];

/**
 * Sends the next transcribed Watch turn for this target through the screen's existing chat send
 * path. The transcript is taken atomically so a re-render cannot send it twice; only after that
 * path settles does the phone release its durable copy of the Watch clip.
 */
export function useWatchTranscriptSender(
  target: string,
  send: (entry: PendingWatchTranscript) => Promise<void>,
) {
  const state = useSyncExternalStore(
    subscribeWatchTranscripts,
    getWatchTranscriptState,
    getWatchTranscriptState,
  );
  const queue = state[target] ?? EMPTY_QUEUE;
  const inFlightRef = useRef(new Set<string>());
  const sendRef = useRef(send);

  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  useEffect(() => {
    const entry = queue[0];
    if (!entry || inFlightRef.current.has(entry.id)) {
      return;
    }
    inFlightRef.current.add(entry.id);
    takeWatchTranscript(target, entry.id);
    void sendRef
      .current(entry)
      .catch((error: unknown) => {
        logger.warn('[watch-bridge] sending Watch transcript failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      })
      .finally(() => {
        inFlightRef.current.delete(entry.id);
        OmiroWatchBridge.completeRecording(entry.turnId);
        if (entry.taskIdentifier) {
          OmiroWatchBridge.endProcessing(entry.taskIdentifier);
        }
      });
  }, [queue, target]);
}
