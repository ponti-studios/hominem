import { useEffect, useRef, useState } from 'react';

import type { ComposerProps } from './composer.types';
import { type ComposerMessageStore, useComposerMessageStore } from './useComposerMessageStore';

// The saved draft stays editable until the previous stream releases the send mutation.
// A change to the text, the chat, or an approval invalidates the queued intent.
export function useReplySteering(
  props: ComposerProps,
  store: ComposerMessageStore,
  hasAttachments: boolean,
  submit: (kind: 'message', message: string, ready: true) => void,
) {
  const chat = props.mode === 'chat' ? props : undefined;
  const generation = chat?.generation;
  const hasText = useComposerMessageStore(store, (message) => !!message.trim());
  const blocked = !chat || chat.isAwaitingApproval || chat.generationFailed || hasAttachments;
  const [pending, setPending] = useState<{
    message: string;
    id?: string;
    steer: boolean;
    error?: string;
  } | null>(null);
  const sent = useRef<typeof pending>(null);
  const undo = () => setPending(null);
  const invalid =
    blocked ||
    !!(
      generation &&
      (generation.id !== pending?.id ||
        // Only a new stop failure disarms; an error already present when the
        // person retries steering is stale and must not block the retry.
        (generation.error && generation.error !== pending?.error) ||
        (!pending?.steer && generation.isStopping))
    );
  if (pending && invalid) {
    undo();
  }
  useEffect(() => store.subscribe(() => setPending(null)), [store]);
  useEffect(() => {
    if (
      !pending ||
      invalid ||
      generation ||
      chat?.chatSend.isChatSending ||
      sent.current === pending ||
      pending.message !== store.getMessage()
    ) {
      return;
    }
    sent.current = pending;
    submit('message', pending.message, true);
  }, [invalid, chat?.chatSend.isChatSending, generation, pending, store, submit]);
  const queued = !!pending && !pending.steer;
  function schedule(steer: boolean) {
    if (!generation || generation.isStopping || blocked || !hasText) {
      return;
    }
    setPending({ id: generation.id, message: store.getMessage(), steer, error: generation.error });
    if (steer) {
      generation.onCancel();
    }
  }
  return {
    visible: !blocked && hasText && !!(generation || pending),
    queued,
    stopping: !!generation?.isStopping || !!pending?.steer,
    undo,
    queue: () => schedule(false),
    steer: () => schedule(true),
    stop: () => {
      undo();
      generation?.onCancel();
    },
  };
}
