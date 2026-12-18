import { useCallback, useState } from 'react';

import { createComposerMessageStore, type ComposerMessageStore } from './useComposerMessageStore';

interface UseComposerDraftOptions {
  initialMessage?: string;
  onDraftChange?: (message: string) => void;
}

export function useComposerDraft({
  initialMessage = '',
  onDraftChange,
}: UseComposerDraftOptions = {}) {
  const [store] = useState<ComposerMessageStore>(() => createComposerMessageStore(initialMessage));

  const setMessage = useCallback(
    (nextMessage: string) => {
      store.setMessage(nextMessage);
      onDraftChange?.(nextMessage);
    },
    [store, onDraftChange],
  );

  const clearDraft = useCallback(() => setMessage(''), [setMessage]);

  return {
    store,
    getMessage: store.getMessage,
    setMessage,
    clearDraft,
  };
}
