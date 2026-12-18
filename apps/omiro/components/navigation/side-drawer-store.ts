import { useSyncExternalStore } from 'react';

let isOpen = false;
const listeners = new Set<() => void>();

export function setSideDrawerOpen(next: boolean) {
  if (isOpen === next) {
    return;
  }
  isOpen = next;
  for (const listener of listeners) {
    listener();
  }
}

export function useSideDrawerOpen() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => isOpen,
    () => false,
  );
}
