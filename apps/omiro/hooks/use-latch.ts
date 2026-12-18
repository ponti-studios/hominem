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

export function useLatch() {
  return useState(createLatch)[0];
}
