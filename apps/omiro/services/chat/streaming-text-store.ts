import type { AssistantMessage } from '@ag-ui/core';
import { useSyncExternalStore } from 'react';

import { appendTextDelta, startAssistantMessage } from './ag-ui-messages';

// Live text of replies that are still arriving, keyed by the provisional
// message id. It lives outside React Query on purpose: every revealed word
// would otherwise rewrite the messages array and re-render the whole chat list.
// Only the one <StreamingMessageText> reading an id re-renders.
//
// Each reply is an AG-UI assistant message built up from text deltas, the same
// way a TEXT_MESSAGE_CONTENT stream builds one. The string the bubble reads is
// that message's content.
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
