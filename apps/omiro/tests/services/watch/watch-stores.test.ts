import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  cancelPhoneGeneration,
  clearPhoneGeneration,
  getPhoneGeneration,
  resetPhoneGenerationForTests,
  setPhoneGeneration,
  subscribePhoneGeneration,
} from '~/services/chat/phone-generation-store';
import {
  getPhoneRecordingStopRequest,
  requestPhoneRecordingStop,
  resetPhoneRecordingStopRequestsForTests,
  subscribePhoneRecordingStopRequests,
} from '~/services/voice/recorder-command-store';

describe('phone generation store', () => {
  beforeEach(() => {
    resetPhoneGenerationForTests();
  });

  it('publishes generation state and only clears the current chat', () => {
    const seen: (string | null)[] = [];
    const unsubscribe = subscribePhoneGeneration((value) => seen.push(value.chatId));

    setPhoneGeneration({
      chatId: 'chat-1',
      generationId: 'g1',
      stage: 'running',
      error: null,
      cancel: null,
    });
    expect(getPhoneGeneration()).toMatchObject({ chatId: 'chat-1', stage: 'running' });

    clearPhoneGeneration('other-chat');
    expect(getPhoneGeneration().chatId).toBe('chat-1');

    clearPhoneGeneration('chat-1');
    expect(getPhoneGeneration().chatId).toBeNull();
    expect(seen.at(-1)).toBeNull();
    unsubscribe();
  });

  it('invokes the registered cancel function', async () => {
    const cancel = vi.fn(async () => undefined);
    setPhoneGeneration({
      chatId: 'chat-1',
      generationId: 'g1',
      stage: 'preparing',
      error: null,
      cancel,
    });

    await expect(cancelPhoneGeneration()).resolves.toBe(true);
    expect(cancel).toHaveBeenCalledTimes(1);

    setPhoneGeneration({
      chatId: 'chat-1',
      generationId: null,
      stage: null,
      error: null,
      cancel: null,
    });
    await expect(cancelPhoneGeneration()).resolves.toBe(false);
  });
});

describe('phone recording stop requests', () => {
  beforeEach(() => {
    resetPhoneRecordingStopRequestsForTests();
  });

  it('notifies subscribers each time the Watch asks to stop', () => {
    const seen: number[] = [];
    const unsubscribe = subscribePhoneRecordingStopRequests((value) => seen.push(value));

    requestPhoneRecordingStop();
    requestPhoneRecordingStop();

    expect(getPhoneRecordingStopRequest()).toBe(2);
    expect(seen).toEqual([0, 1, 2]);
    unsubscribe();
  });
});
