import { useSyncExternalStore } from 'react';

let holding = false;
const listeners = new Set<() => void>();

export function setSignInHold(next: boolean) {
  if (holding === next) {
    return;
  }
  holding = next;
  listeners.forEach((listener) => listener());
}

export function useSignInHold() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => holding,
    () => holding,
  );
}
