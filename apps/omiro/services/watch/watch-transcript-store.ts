export const NEW_CHAT_TRANSCRIPT_TARGET = 'new';

export interface PendingWatchTranscript {
  id: string;
  turnId: string;
  transcript: string;
  taskIdentifier?: string;
  createdAt: number;
}

export type WatchTranscriptState = Record<string, PendingWatchTranscript[]>;

let state: WatchTranscriptState = {};
let snapshot: WatchTranscriptState = {};
const listeners = new Set<(value: WatchTranscriptState) => void>();

function emit() {
  snapshot = { ...state };
  for (const listener of listeners) {
    listener(snapshot);
  }
}

export function getWatchTranscriptState() {
  return snapshot;
}

export function subscribeWatchTranscripts(listener: (value: WatchTranscriptState) => void) {
  listeners.add(listener);
  listener(snapshot);
  return () => {
    listeners.delete(listener);
  };
}

export function enqueueWatchTranscript(
  target: string,
  transcript: Omit<PendingWatchTranscript, 'createdAt'> & { createdAt?: number },
) {
  const queue = state[target] ?? [];
  if (queue.some((entry) => entry.id === transcript.id)) {
    return;
  }
  const entry: PendingWatchTranscript = {
    ...transcript,
    createdAt: transcript.createdAt ?? Date.now(),
  };
  state = {
    ...state,
    [target]: [...queue, entry],
  };
  emit();
}

export function takeWatchTranscript(target: string, id?: string) {
  const queue = state[target] ?? [];
  if (queue.length === 0) {
    return undefined;
  }
  const index = id ? queue.findIndex((entry) => entry.id === id) : 0;
  if (index === -1) {
    return undefined;
  }
  const entry = queue[index];
  const rest = [...queue.slice(0, index), ...queue.slice(index + 1)];
  const nextState = { ...state };
  if (rest.length === 0) {
    delete nextState[target];
  } else {
    nextState[target] = rest;
  }
  state = nextState;
  emit();
  return entry;
}

export function resetWatchTranscriptsForTests() {
  state = {};
  emit();
}
