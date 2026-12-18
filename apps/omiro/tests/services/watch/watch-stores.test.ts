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
import {
  enqueueWatchTranscript,
  getWatchTranscriptState,
  resetWatchTranscriptsForTests,
  subscribeWatchTranscripts,
  takeWatchTranscript,
} from '~/services/watch/watch-transcript-store';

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

describe('watch transcript store', () => {
  beforeEach(() => {
    resetWatchTranscriptsForTests();
  });

  it('queues per target and takes entries in order or by id', () => {
    const seen: (string | undefined)[] = [];
    const unsubscribe = subscribeWatchTranscripts((state) =>
      seen.push(Object.keys(state).join(',')),
    );

    enqueueWatchTranscript('new', { id: 't1', turnId: 'turn-1', transcript: 'first' });
    enqueueWatchTranscript('chat-1', {
      id: 't2',
      turnId: 'turn-2',
      transcript: 'second',
      createdAt: 42,
    });

    expect(getWatchTranscriptState()['new']).toHaveLength(1);
    expect(takeWatchTranscript('new', 'missing')).toBeUndefined();
    expect(takeWatchTranscript('new')).toMatchObject({
      id: 't1',
      transcript: 'first',
    });
    expect(getWatchTranscriptState()['new']).toBeUndefined();
    expect(takeWatchTranscript('chat-1', 't2')).toMatchObject({
      id: 't2',
      createdAt: 42,
    });
    expect(getWatchTranscriptState()['chat-1']).toBeUndefined();
    expect(seen.at(-1)).toBe('');
    unsubscribe();
  });

  it('ignores a duplicate entry with the same id in the same queue', () => {
    enqueueWatchTranscript('new', { id: 't1', turnId: 'turn-1', transcript: 'first' });
    enqueueWatchTranscript('new', { id: 't1', turnId: 'turn-1', transcript: 'second' });

    expect(getWatchTranscriptState()['new']).toHaveLength(1);
    expect(getWatchTranscriptState()['new']?.[0]?.transcript).toBe('first');
  });
});
