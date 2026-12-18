import { logger } from '@hominem/telemetry';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import OmiroWatchBridge from '~/modules/watch-bridge';

import {
  getWatchTranscriptState,
  subscribeWatchTranscripts,
  takeWatchTranscript,
  type PendingWatchTranscript,
} from './watch-transcript-store';

const EMPTY_QUEUE: PendingWatchTranscript[] = [];
const MAX_WATCH_SEND_ATTEMPTS = 5;
const WATCH_SEND_RETRY_BASE_MS = 1_000;
const WATCH_SEND_RETRY_MAX_MS = 30_000;

function watchSendRetryDelay(failedAttempts: number) {
  return Math.min(
    WATCH_SEND_RETRY_BASE_MS * 2 ** Math.max(0, failedAttempts - 1),
    WATCH_SEND_RETRY_MAX_MS,
  );
}

/**
 * Sends the next transcribed Watch turn for this target through the screen's existing chat send
 * path. The entry and durable phone copy stay until the send succeeds, with bounded backoff on
 * transient failures. Same turn ids are idempotent through the caller-owned generation id, and
 * queue entries dedupe by id so a re-render or recovery cannot send the same clip twice.
 */
export function useWatchTranscriptSender(
  target: string,
  send: (entry: PendingWatchTranscript) => Promise<void>,
  onFailure?: (entry: PendingWatchTranscript, error: unknown) => void,
) {
  const state = useSyncExternalStore(
    subscribeWatchTranscripts,
    getWatchTranscriptState,
    getWatchTranscriptState,
  );
  const queue = state[target] ?? EMPTY_QUEUE;
  const inFlightRef = useRef(new Set<string>());
  const attemptsRef = useRef(new Map<string, number>());
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryEntryRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const sendRef = useRef(send);
  const failureRef = useRef(onFailure);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    sendRef.current = send;
    failureRef.current = onFailure;
  }, [onFailure, send]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      retryEntryRef.current = null;
    };
  }, []);

  useEffect(() => {
    const entry = queue[0];
    if (!entry || inFlightRef.current.has(entry.id) || retryEntryRef.current === entry.id) {
      return;
    }
    inFlightRef.current.add(entry.id);
    void sendRef.current(entry).then(
      () => {
        inFlightRef.current.delete(entry.id);
        attemptsRef.current.delete(entry.id);
        takeWatchTranscript(target, entry.id);
        OmiroWatchBridge.completeRecording(entry.turnId);
        if (entry.taskIdentifier) {
          OmiroWatchBridge.endProcessing(entry.taskIdentifier);
        }
      },
      (error: unknown) => {
        inFlightRef.current.delete(entry.id);
        if (!mountedRef.current) {
          return;
        }
        const attempts = (attemptsRef.current.get(entry.id) ?? 0) + 1;
        attemptsRef.current.set(entry.id, attempts);
        logger.warn('[watch-bridge] sending Watch transcript failed', {
          attempt: attempts,
          error: error instanceof Error ? error.message : String(error),
        });
        if (attempts < MAX_WATCH_SEND_ATTEMPTS) {
          retryEntryRef.current = entry.id;
          retryTimerRef.current = setTimeout(() => {
            retryTimerRef.current = null;
            retryEntryRef.current = null;
            setRetryTick((tick) => tick + 1);
          }, watchSendRetryDelay(attempts));
          return;
        }
        failureRef.current?.(entry, error);
        if (entry.taskIdentifier) {
          OmiroWatchBridge.endProcessing(entry.taskIdentifier);
        }
      },
    );
  }, [queue, retryTick, target]);
}
