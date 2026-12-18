import { useEffect, useRef, useState } from 'react';

import type { ComposerProps } from './composer.types';
import { type ComposerMessageStore, useComposerMessageStore } from './useComposerMessageStore';

type PendingSteer = {
  message: string;
  id?: string;
  steer: boolean;
  error?: string;
};

type ChatComposerProps = Extract<ComposerProps, { mode: 'chat' }>;

function isBlocked(chat: ChatComposerProps | undefined, hasAttachments: boolean) {
  if (!chat) {
    return true;
  }
  if (chat.isAwaitingApproval || chat.generationFailed) {
    return true;
  }
  return hasAttachments;
}

function isPendingInvalid(
  pending: PendingSteer | null,
  generation: ChatComposerProps['generation'],
  blocked: boolean,
) {
  if (blocked) {
    return true;
  }
  if (!pending || !generation) {
    return false;
  }
  if (generation.id !== pending.id) {
    return true;
  }
  if (generation.error && generation.error !== pending.error) {
    return true;
  }
  return !pending.steer && Boolean(generation.isStopping);
}

function shouldSubmitPending({
  generation,
  invalid,
  isChatSending,
  pending,
  sent,
  store,
}: {
  generation: ChatComposerProps['generation'];
  invalid: boolean;
  isChatSending: boolean | undefined;
  pending: PendingSteer | null;
  sent: PendingSteer | null;
  store: ComposerMessageStore;
}) {
  if (!pending || invalid) {
    return false;
  }
  if (generation || isChatSending) {
    return false;
  }
  if (sent === pending) {
    return false;
  }
  return pending.message === store.getMessage();
}

function canSchedule(
  generation: ChatComposerProps['generation'],
  blocked: boolean,
  hasText: boolean,
) {
  if (!generation || generation.isStopping || blocked) {
    return false;
  }
  return hasText;
}

export function useReplySteering(
  props: ComposerProps,
  store: ComposerMessageStore,
  hasAttachments: boolean,
  submit: (kind: 'message', message: string, ready: true) => void,
) {
  const chat = props.mode === 'chat' ? props : undefined;
  const generation = chat?.generation;
  const hasText = useComposerMessageStore(store, (message) => !!message.trim());
  const blocked = isBlocked(chat, hasAttachments);
  const [pending, setPending] = useState<PendingSteer | null>(null);
  const sent = useRef<PendingSteer | null>(null);
  const invalid = isPendingInvalid(pending, generation, blocked);
  const undo = () => setPending(null);
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  }, [submit]);

  if (pending && invalid) {
    undo();
  }

  useEffect(() => store.subscribe(() => setPending(null)), [store]);
  useEffect(() => {
    const isChatSending = chat?.chatSend.isChatSending;
    if (
      !shouldSubmitPending({
        generation,
        invalid,
        isChatSending,
        pending,
        sent: sent.current,
        store,
      }) ||
      !pending
    ) {
      return;
    }
    sent.current = pending;
    submitRef.current('message', pending.message, true);
  }, [chat?.chatSend.isChatSending, generation, invalid, pending, store]);

  const queued = !!pending && !pending.steer;
  function schedule(steer: boolean) {
    if (!canSchedule(generation, blocked, hasText) || !generation) {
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
