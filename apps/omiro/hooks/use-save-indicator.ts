import { useEffect, useRef, useState } from 'react';

import type { NoteSaveStatus } from './use-note-editor';

export const SAVE_INDICATOR_GRACE_MS = 1200;
export const SAVE_INDICATOR_LINGER_MS = 1500;

export type SaveIndicator = 'none' | 'saving' | 'saved' | 'offline' | 'error';

export function useSaveIndicator(saveStatus: NoteSaveStatus, isOnline: boolean): SaveIndicator {
  const [shown, setShown] = useState<SaveIndicator>('none');
  const shownRef = useRef<SaveIndicator>('none');
  const graceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lingerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const show = (next: SaveIndicator) => {
      shownRef.current = next;
      setShown(next);
    };
    const clearTimers = () => {
      if (graceTimer.current) {
        clearTimeout(graceTimer.current);
        graceTimer.current = null;
      }
      if (lingerTimer.current) {
        clearTimeout(lingerTimer.current);
        lingerTimer.current = null;
      }
    };

    if (saveStatus === 'error') {
      clearTimers();
      show('error');
      return clearTimers;
    }

    if (saveStatus === 'saving') {
      if (lingerTimer.current) {
        clearTimeout(lingerTimer.current);
        lingerTimer.current = null;
      }
      if (shownRef.current === 'none') {
        if (!graceTimer.current) {
          graceTimer.current = setTimeout(() => {
            graceTimer.current = null;
            show('saving');
          }, SAVE_INDICATOR_GRACE_MS);
        }
      } else {
        show('saving');
      }
      return undefined;
    }

    clearTimers();
    if (shownRef.current === 'saving' || shownRef.current === 'error') {
      show('saved');
      lingerTimer.current = setTimeout(() => {
        lingerTimer.current = null;
        show('none');
      }, SAVE_INDICATOR_LINGER_MS);
    }
    return undefined;
  }, [saveStatus]);

  useEffect(
    () => () => {
      if (graceTimer.current) {
        clearTimeout(graceTimer.current);
      }
      if (lingerTimer.current) {
        clearTimeout(lingerTimer.current);
      }
    },
    [],
  );

  if (!isOnline && saveStatus !== 'saved') {
    return 'offline';
  }
  return shown;
}
