import type { ChatGenerationStage } from './chat-generation';

export interface PhoneGenerationSnapshot {
  chatId: string | null;
  generationId: string | null;
  stage: ChatGenerationStage | null;
  error: string | null;
  cancel: (() => Promise<void> | void) | null;
}

const EMPTY: PhoneGenerationSnapshot = {
  chatId: null,
  generationId: null,
  stage: null,
  error: null,
  cancel: null,
};

let snapshot: PhoneGenerationSnapshot = EMPTY;
const listeners = new Set<(value: PhoneGenerationSnapshot) => void>();

function emit(next: PhoneGenerationSnapshot) {
  snapshot = next;
  for (const listener of listeners) {
    listener(snapshot);
  }
}

export function getPhoneGeneration(): PhoneGenerationSnapshot {
  return snapshot;
}

export function subscribePhoneGeneration(listener: (value: PhoneGenerationSnapshot) => void) {
  listeners.add(listener);
  listener(snapshot);
  return () => {
    listeners.delete(listener);
  };
}

export function setPhoneGeneration(next: PhoneGenerationSnapshot) {
  if (
    snapshot.chatId === next.chatId &&
    snapshot.generationId === next.generationId &&
    snapshot.stage === next.stage &&
    snapshot.error === next.error &&
    snapshot.cancel === next.cancel
  ) {
    return;
  }
  emit(next);
}

export function clearPhoneGeneration(chatId: string) {
  if (snapshot.chatId !== chatId) {
    return;
  }
  emit(EMPTY);
}

export async function cancelPhoneGeneration() {
  const cancel = snapshot.cancel;
  if (!cancel) {
    return false;
  }
  await cancel();
  return true;
}

export function resetPhoneGenerationForTests() {
  emit(EMPTY);
}
