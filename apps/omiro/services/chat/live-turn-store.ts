import type { ChatMessageItem } from '@hominem/chat';
import { useSyncExternalStore } from 'react';

const STREAMING_ID_PREFIX = 'streaming-';

export function streamingIdFor(generationId: string) {
  return `${STREAMING_ID_PREFIX}${generationId}`;
}

type LiveReply = 'pending' | 'streaming' | 'done' | 'idle';

interface LiveTurn {
  generationId: string;
  knownIds: ReadonlySet<string>;
  user: ChatMessageItem | null;
  replacesMessageId: string | null;
  reply: LiveReply;
  replyStartedAt: string;
  committed: ChatMessageItem | null;
}

export interface LiveChat {
  turn: LiveTurn | null;
  keys: ReadonlyMap<string, string>;
}

const EMPTY: LiveChat = { turn: null, keys: new Map() };

const chats = new Map<string, LiveChat>();
const listeners = new Map<string, Set<() => void>>();

function read(chatId: string): LiveChat {
  return chats.get(chatId) ?? EMPTY;
}

function write(chatId: string, next: LiveChat) {
  chats.set(chatId, next);
  for (const listener of listeners.get(chatId) ?? []) {
    listener();
  }
}

function withKey(keys: ReadonlyMap<string, string>, messageId: string, key: string) {
  if (keys.get(messageId) === key) {
    return keys;
  }
  const next = new Map(keys);
  next.set(messageId, key);
  return next;
}

export function getLiveChat(chatId: string): LiveChat {
  return read(chatId);
}

function subscribeToLiveChat(chatId: string, listener: () => void) {
  let set = listeners.get(chatId);
  if (!set) {
    set = new Set();
    listeners.set(chatId, set);
  }
  set.add(listener);
  return () => {
    set.delete(listener);
    if (set.size === 0) {
      listeners.delete(chatId);
    }
  };
}

export function useLiveChat(chatId: string): LiveChat {
  return useSyncExternalStore(
    (listener) => subscribeToLiveChat(chatId, listener),
    () => read(chatId),
  );
}

export function beginLiveTurn(
  chatId: string,
  input: {
    generationId: string;
    knownIds: Iterable<string>;
    user?: ChatMessageItem | null;
    replacesMessageId?: string | null;
  },
) {
  const current = read(chatId);
  const user = input.user ?? null;
  write(chatId, {
    keys: user ? withKey(current.keys, user.id, user.renderKey ?? user.id) : current.keys,
    turn: {
      generationId: input.generationId,
      knownIds: new Set(input.knownIds),
      user,
      replacesMessageId: input.replacesMessageId ?? null,
      reply: 'pending',
      replyStartedAt: new Date().toISOString(),
      committed: null,
    },
  });
}

export function acceptLiveUserMessage(
  chatId: string,
  generationId: string,
  accepted: ChatMessageItem,
) {
  const { turn, keys } = read(chatId);
  if (turn?.generationId !== generationId) {
    return;
  }
  const key = turn.user ? (keys.get(turn.user.id) ?? turn.user.id) : accepted.id;
  write(chatId, {
    keys: withKey(keys, accepted.id, key),
    turn: { ...turn, user: { ...accepted, renderKey: key } },
  });
}

export function startLiveReply(
  chatId: string,
  generationId: string,
  persistedIds: () => Iterable<string>,
) {
  const current = read(chatId);
  if (current.turn?.generationId === generationId) {
    if (current.turn.reply === 'streaming') {
      return;
    }
    write(chatId, { ...current, turn: { ...current.turn, reply: 'streaming' } });
    return;
  }
  write(chatId, {
    keys: current.keys,
    turn: {
      generationId,
      knownIds: new Set(persistedIds()),
      user: null,
      replacesMessageId: null,
      reply: 'streaming',
      replyStartedAt: new Date().toISOString(),
      committed: null,
    },
  });
}

export function finishLiveReply(chatId: string, generationId: string, committed: ChatMessageItem) {
  const { turn, keys } = read(chatId);
  const key = streamingIdFor(generationId);
  const nextKeys = withKey(keys, committed.id, key);
  if (turn?.generationId !== generationId) {
    write(chatId, { turn, keys: nextKeys });
    return;
  }
  write(chatId, {
    keys: nextKeys,
    turn: { ...turn, reply: 'done', committed: { ...committed, renderKey: key } },
  });
}

export function dropLiveReply(chatId: string, generationId: string, adoptedId?: string) {
  const { turn, keys } = read(chatId);
  const nextKeys = adoptedId ? withKey(keys, adoptedId, streamingIdFor(generationId)) : keys;
  if (turn?.generationId !== generationId) {
    return;
  }
  write(chatId, {
    keys: nextKeys,
    turn: { ...turn, reply: 'idle', replacesMessageId: null },
  });
}

export function retireLiveTurn(chatId: string, generationId: string) {
  const { turn, keys } = read(chatId);
  if (turn?.generationId !== generationId || (!turn.user && !turn.committed)) {
    return;
  }
  write(chatId, { keys, turn: { ...turn, user: null, committed: null } });
}

export function clearLiveChat(chatId: string) {
  if (chats.delete(chatId)) {
    for (const listener of listeners.get(chatId) ?? []) {
      listener();
    }
  }
}
