import { useEffect, useRef } from 'react';

import type { NoteSaveStatus } from './use-note-editor';

export function useRetrySaveOnReconnect(
  saveStatus: NoteSaveStatus,
  isOnline: boolean,
  retry: () => void,
) {
  const editsWaitedOffline = useRef(false);

  useEffect(() => {
    if (!isOnline) {
      if (saveStatus !== 'saved') {
        editsWaitedOffline.current = true;
      }
      return;
    }
    if (saveStatus === 'saved') {
      editsWaitedOffline.current = false;
      return;
    }
    if (saveStatus === 'error' && editsWaitedOffline.current) {
      editsWaitedOffline.current = false;
      retry();
    }
  }, [isOnline, retry, saveStatus]);
}
