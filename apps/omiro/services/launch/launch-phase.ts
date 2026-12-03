import { useSyncExternalStore } from 'react';

import { E2E_TESTING } from '~/constants';

// 'splash': the launch overlay is covering the app. 'travel': it is lifting the mascot away, so the
// screen under it can reveal its form. 'done': the overlay is gone. Module state because the overlay
// sits above the router, outside any screen.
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
