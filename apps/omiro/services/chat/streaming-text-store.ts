import type { AssistantMessage } from '@ag-ui/core';
import { useSyncExternalStore } from 'react';

import { appendTextDelta, startAssistantMessage } from './ag-ui-messages';

const messageById = new Map<string, AssistantMessage>();
const listenersById = new Map<string, Set<() => void>>();

function notify(id: string) {
  for (const listener of listenersById.get(id) ?? []) {
    listener();
  }
}

export function appendStreamingMessageText(id: string, text: string) {
  const current = messageById.get(id) ?? startAssistantMessage(id);
  messageById.set(id, appendTextDelta(current, text));
  notify(id);
}

export function clearStreamingMessageText(id: string) {
  if (messageById.delete(id)) {
    notify(id);
  }
}

export function subscribeToStreamingMessageText(id: string, listener: () => void) {
  let listeners = listenersById.get(id);
  if (!listeners) {
    listeners = new Set();
    listenersById.set(id, listeners);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      listenersById.delete(id);
    }
  };
}

export function getStreamingMessageText(id: string) {
  return messageById.get(id)?.content ?? '';
}

export function useStreamingMessageText(id: string) {
  return useSyncExternalStore(
    (listener) => subscribeToStreamingMessageText(id, listener),
    () => getStreamingMessageText(id),
  );
}
