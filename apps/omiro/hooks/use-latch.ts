import { useCallback, useMemo, useRef } from 'react';

/** A mutable on/off flag that never triggers a render, for "already did this" bookkeeping. */
export function useLatch() {
  const latchedRef = useRef(false);
  const isLatched = useCallback(() => latchedRef.current, []);
  const latch = useCallback(() => {
    latchedRef.current = true;
  }, []);
  const release = useCallback(() => {
    latchedRef.current = false;
  }, []);
  // One object for the life of the component, so it can sit in a dependency list without making
  // everything that depends on it (a note editor's saver, for one) start over on every render.
  return useMemo(() => ({ isLatched, latch, release }), [isLatched, latch, release]);
}
