import { useSyncExternalStore } from 'react';

import { E2E_TESTING } from '~/constants';

type LaunchPhase = 'splash' | 'travel' | 'done';

let phase: LaunchPhase = E2E_TESTING ? 'done' : 'splash';
const listeners = new Set<() => void>();

export function setLaunchPhase(next: LaunchPhase) {
  if (phase === next) {
    return;
  }
  phase = next;
  listeners.forEach((listener) => listener());
}

export function useLaunchPhase() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => phase,
    () => phase,
  );
}
