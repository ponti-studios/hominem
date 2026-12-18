import { useSyncExternalStore } from 'react';

export interface ComposerMessageStore {
  getMessage: () => string;
  setMessage: (next: string) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createComposerMessageStore(initialMessage = ''): ComposerMessageStore {
  let message = initialMessage;
  const listeners = new Set<() => void>();

  return {
    getMessage: () => message,
    setMessage: (next) => {
      if (next === message) {
        return;
      }
      message = next;
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function useComposerMessageStore<T>(
  store: ComposerMessageStore,
  selector: (message: string) => T,
): T {
  return useSyncExternalStore(store.subscribe, () => selector(store.getMessage()));
}
