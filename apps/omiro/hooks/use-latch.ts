import { useState } from 'react';

function createLatch() {
  let latched = false;
  return {
    isLatched: () => latched,
    latch: () => {
      latched = true;
    },
    release: () => {
      latched = false;
    },
  };
}

/**
 * A mutable on/off flag that never triggers a render, for "already did this" bookkeeping. It is one
 * object for the life of the component, so it can sit in a dependency list without making everything
 * that depends on it (a note editor's saver, for one) start over on every render.
 */
export function useLatch() {
  return useState(createLatch)[0];
}
