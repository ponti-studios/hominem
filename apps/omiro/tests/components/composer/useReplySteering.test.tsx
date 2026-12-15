// @vitest-environment jsdom
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

import type { ComposerProps } from '~/components/composer/composer.types';
import { createComposerMessageStore } from '~/components/composer/useComposerMessageStore';
import { useReplySteering } from '~/components/composer/useReplySteering';

function setup() {
  const store = createComposerMessageStore('Actually, start at 10.');
  const submit = vi.fn(() => store.setMessage(''));
  const generation = { id: 'run', isStopping: false, onCancel: vi.fn() };
  const props: Extract<ComposerProps, { mode: 'chat' }> = {
    mode: 'chat',
    chatId: 'chat',
    generation,
    chatSend: { isChatSending: true, sendChatMessage: vi.fn() },
  };
  const { result, rerender } = renderHook(
    (next: ComposerProps) => useReplySteering(next, store, false, submit),
    { initialProps: props },
  );
  const finish = () =>
    rerender({
      ...props,
      generation: undefined,
      chatSend: { ...props.chatSend, isChatSending: false },
    });
  return { store, submit, generation, props, result, rerender, finish };
}
describe('reply controls', () => {
  it.each(['queue', 'steer'] as const)('waits for both stream and send mutation for %s', (mode) => {
    const { result, generation, submit, finish, props, rerender } = setup();
    act(() => result.current[mode]());
    expect(generation.onCancel).toHaveBeenCalledTimes(mode === 'steer' ? 1 : 0);
    rerender({ ...props, generation: undefined });
    expect(submit).not.toHaveBeenCalled();
    finish();
    finish();
    expect(submit).toHaveBeenCalledExactlyOnceWith('message', 'Actually, start at 10.', true);
    expect(result.current.visible).toBe(false);
  });
  it.each(['queue', 'steer'] as const)(
    'recovers %s after a failed stop left a stale error',
    (mode) => {
      const { result, generation, submit, finish, props, rerender } = setup();
      rerender({ ...props, generation: { ...generation, error: 'Unable to stop reply.' } });
      act(() => result.current[mode]());
      expect(result.current.visible).toBe(true);
      finish();
      finish();
      expect(submit).toHaveBeenCalledExactlyOnceWith('message', 'Actually, start at 10.', true);
    },
  );
  it.each(['edit', 'undo', 'stop', 'approval', 'failed', 'replacement', 'cancel error'])(
    'disarms on %s',
    (reason) => {
      const { result, generation, submit, finish, props, rerender, store } = setup();
      act(() => (reason === 'cancel error' ? result.current.steer() : result.current.queue()));
      switch (reason) {
        case 'edit':
          act(() => store.setMessage('changed'));
          break;
        case 'undo':
          act(() => result.current.undo());
          break;
        case 'stop':
          act(() => result.current.stop());
          break;
        case 'approval':
          rerender({ ...props, isAwaitingApproval: true, generation: undefined });
          break;
        case 'failed':
          rerender({ ...props, generationFailed: true, generation: undefined });
          break;
        case 'replacement':
          rerender({ ...props, generation: { ...generation, id: 'new' } });
          break;
        case 'cancel error':
          rerender({ ...props, generation: { ...generation, error: 'Unable to stop' } });
          break;
      }
      finish();
      expect(submit).not.toHaveBeenCalled();
      expect(store.getMessage()).toBeTruthy();
    },
  );
});
