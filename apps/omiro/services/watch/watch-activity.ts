import { readLastThread } from '~/services/navigation/launch-state';

import { NEW_CHAT_TRANSCRIPT_TARGET } from './watch-transcript-store';

export const NEW_WATCH_CONVERSATION_ID = '__new__';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A Watch turn id is a UUID, so it can double as the idempotent generation id for retries. */
export function watchTurnGenerationId(turnId: string): string | undefined {
  return UUID_PATTERN.test(turnId) ? turnId : undefined;
}

export function watchChatIdFromPath(pathname: string): string | null {
  const match = /^(?:\/\(protected\))?\/chats\/([^/]+)/.exec(pathname);
  const raw = match?.[1];
  if (!raw || raw === 'archived') {
    return null;
  }
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function isNewChatPath(pathname: string): boolean {
  return /^(?:\/\(protected\))?\/new-chat\/?$/.test(pathname);
}

export function watchTranscriptTarget(pathname: string): string {
  const activeChatId = watchChatIdFromPath(pathname);
  if (activeChatId) {
    return activeChatId;
  }
  if (isNewChatPath(pathname)) {
    return NEW_CHAT_TRANSCRIPT_TARGET;
  }
  const last = readLastThread();
  return last?.kind === 'chat' ? last.id : NEW_CHAT_TRANSCRIPT_TARGET;
}
